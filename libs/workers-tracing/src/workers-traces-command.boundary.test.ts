import { layerTest } from "@effect/platform-node/NodeHttpServer";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, Option, Ref, Stream, pipe } from "effect";
import { HttpClient, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { expect, test } from "vite-plus/test";

import { TRACE_VERIFY_HEADER, missingOf, spansOf, traceOf } from "#/span/index.ts";

import {
  buildOtelQueryParameters,
  buildVerificationRequest,
  buildWideEventQueryParameters,
} from "./workers-traces-command.ts";

/** @hime5 workers-tracing.test.command-boundary.sent-at */
const SENT_AT = 1_794_277_886_000;

/** @hime5 workers-tracing.test.command-boundary.captured-request */
interface CapturedRequest {
  readonly url: string;
  readonly verifyHeader: Option.Option<string>;
}

/** @hime5 workers-tracing.test.command-boundary.boundary-result */
interface BoundaryResult {
  readonly captured: CapturedRequest;
  readonly markedUrl: string;
  readonly marker: string;
}

/** @hime5 workers-tracing.test.command-boundary.fallback-port */
const FALLBACK_PORT = 0;

const portOf = (address: object): number => {
  if ("port" in address && typeof address.port === "number") {
    return address.port;
  }
  return FALLBACK_PORT;
};

const serveCapture = (
  capturedRef: Ref.Ref<CapturedRequest>,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  HttpServerRequest.HttpServerRequest
> =>
  Effect.gen(function* handle() {
    const req = yield* HttpServerRequest.HttpServerRequest;
    yield* Ref.set(capturedRef, {
      url: req.url,
      verifyHeader: Option.fromUndefinedOr(req.headers[TRACE_VERIFY_HEADER]),
    });
    return HttpServerResponse.text("ok");
  });

/** @hime5 workers-tracing.test.command-boundary.execute */
const executeAgainstTestServer = Effect.gen(function* verifyHttpBoundary() {
  const capturedRef = yield* Ref.make<CapturedRequest>({ url: "", verifyHeader: Option.none() });
  const server = yield* HttpServer.HttpServer;
  yield* server.serve(serveCapture(capturedRef));
  const baseUrl = `http://127.0.0.1:${String(portOf(server.address))}/health?mode=check`;
  const { request, markedUrl, marker } = buildVerificationRequest(baseUrl, SENT_AT);
  yield* HttpClient.execute(request);
  const captured = yield* Ref.get(capturedRef);
  return { captured, markedUrl, marker };
});

const assertQueryBuilders = (marker: string): void => {
  expect(buildOtelQueryParameters(Option.some("portfolio"), [])).toStrictEqual({
    datasets: ["otel"],
    filterCombination: "and",
    filters: [{ key: "$metadata.service", operation: "eq", type: "string", value: "portfolio" }],
  });
  expect(buildWideEventQueryParameters(Option.some("portfolio"), marker)).toStrictEqual({
    datasets: ["cloudflare-workers"],
    filterCombination: "and",
    filters: [{ key: "$metadata.service", operation: "eq", type: "string", value: "portfolio" }],
    needle: { value: marker },
  });
  expect(buildOtelQueryParameters(Option.none(), [])).toStrictEqual({
    datasets: ["otel"],
    filterCombination: "and",
    filters: [],
  });
};

const assertBoundaryResult = ({ captured, markedUrl, marker }: BoundaryResult): void => {
  const header = Option.getOrUndefined(captured.verifyHeader);
  const otelRow = {
    $metadata: {
      traceId: "trace-boundary-1",
      spanId: "span-boundary-1",
      service: "portfolio",
      message: "GET /health",
      duration: 14,
    },
    $workers: {
      event: { request: { url: markedUrl, headers: { [TRACE_VERIFY_HEADER]: header } } },
    },
  };
  const wideEventRow = {
    $metadata: { service: "portfolio" },
    source: {
      message: "wide_event",
      annotations: {
        event: "wide_event",
        service: "portfolio",
        method: "GET",
        route: "/health",
        durationMs: 12,
        hasError: false,
        verifyMarker: header,
        traceId: "trace-wide-1",
        spans: [{ name: "portfolio.render", durationMs: 5, status: "ok" }],
      },
    },
  };
  const selectedIds = pipe(
    spansOf(otelRow),
    traceOf(markedUrl, marker),
    Arr.map((span) => span.spanId),
  );
  const wideSelected = traceOf(markedUrl, marker)(spansOf(wideEventRow));

  expect(header).toBe(marker);
  expect(captured.url).toContain(`${marker}=1`);
  expect(captured.url).toContain("mode=check");
  expect(selectedIds).toStrictEqual(["span-boundary-1"]);
  expect(missingOf(["GET /health", "portfolio.render"])(wideSelected)).toStrictEqual([]);
};

test("verification request delivers x-trace-verify header and marked URL over HTTP and queries native otel dataset", () =>
  Effect.runPromise(
    executeAgainstTestServer.pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          assertBoundaryResult(result);
          assertQueryBuilders(result.marker);
        }),
      ),
      Effect.scoped,
      Effect.provide(layerTest),
    ),
  ));

/** @hime5 workers-tracing.test.command-boundary.bin */
const BIN = `${import.meta.dirname}/../bin/workers-traces.ts`;

/** @hime5 workers-tracing.test.command-boundary.forbidden */
const FORBIDDEN = 403;

/** @hime5 workers-tracing.test.command-boundary.denied-body */
const DENIED_BODY = `{"success":false,"errors":[{"message":"Forbidden"}]}`;

/** @hime5 workers-tracing.test.command-boundary.stderr-of-denied-run */
const stderrOfDeniedRun = Effect.gen(function* deniedRun() {
  const server = yield* HttpServer.HttpServer;
  yield* server.serve(
    Effect.succeed(
      HttpServerResponse.text(DENIED_BODY, {
        status: FORBIDDEN,
        contentType: "application/json",
      }),
    ),
  );
  const port = String(portOf(server.address));
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make("node", [BIN, "--expect", "fetch"], {
      extendEnv: true,
      env: {
        CLOUDFLARE_API_BASE_URL: `http://127.0.0.1:${port}/client/v4`,
        CLOUDFLARE_API_TOKEN: "token-without-observability",
        CLOUDFLARE_ACCOUNT_ID: "account",
      },
    }),
  );
  return yield* handle.stderr.pipe(Stream.decodeText(), Stream.mkString);
});

test("a token that cannot read Workers Observability is named as such", () =>
  Effect.gen(function* denied() {
    const stderr = yield* stderrOfDeniedRun;

    expect(stderr).toContain(
      "The Cloudflare API token cannot read Workers Observability (Forbidden); grant it Workers Observability Read",
    );
  }).pipe(Effect.scoped, Effect.provide([layerTest, nodeServices]), Effect.runPromise));

import { layerTest } from "@effect/platform-node/NodeHttpServer";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, Number as Num, Option, Ref, Stream, String as Str } from "effect";
import type { PlatformError } from "effect";
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import type { HttpServerError } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { describe, expect, test } from "vite-plus/test";

import {
  CHILD_SPAN,
  QUERIES_BEFORE_ARRIVAL,
  PREVIOUS_DEPLOY_EVENTS,
  QUERY_PATH,
  ROOT_SPAN,
  SERVICE,
} from "./skill-tasks.test.fixture.ts";

/** @hime5 workers-tracing.test.skill-tasks.bin */
const BIN = `${import.meta.dirname}/../bin/workers-traces.ts`;

/** @hime5 workers-tracing.test.skill-tasks.timeout */
const TIMEOUT = 90_000;

/** @hime5 workers-tracing.test.skill-tasks.fallback-port */
const FALLBACK_PORT = 0;

/** @hime5 workers-tracing.test.skill-tasks.success */
const SUCCESS = 0;

/** @hime5 workers-tracing.test.skill-tasks.no-queries */
const NO_QUERIES = 0;

/** @hime5 workers-tracing.test.skill-tasks.solution */
type Solution = (appUrl: string) => readonly string[];

/** @hime5 workers-tracing.test.skill-tasks.scenario */
type Scenario = "arrives-late" | "never-arrives";

/** @hime5 workers-tracing.test.skill-tasks.run */
interface Run {
  readonly exitCode: number;
  readonly stdout: string;
}

/** @hime5 workers-tracing.test.skill-tasks.run-failure */
type RunFailure = PlatformError.PlatformError | HttpServerError.ServeError;

/** @hime5 workers-tracing.test.skill-tasks.grade */
interface Grade {
  readonly arrivesLate: Run;
  readonly neverArrives: Run;
}

const checksTheDeployedRequest: Solution = (appUrl) => [
  "--request",
  appUrl,
  "--expect",
  ROOT_SPAN,
  "--expect",
  CHILD_SPAN,
  "--wait",
  "15",
];

const readsAnyRecentSpan: Solution = () => [
  "--expect",
  ROOT_SPAN,
  "--expect",
  CHILD_SPAN,
  "--wait",
  "15",
];

const checksOnlyOnce: Solution = (appUrl) => [
  "--request",
  appUrl,
  "--expect",
  ROOT_SPAN,
  "--expect",
  CHILD_SPAN,
];

const portOf = (address: object): number => {
  if ("port" in address && typeof address.port === "number") {
    return address.port;
  }
  return FALLBACK_PORT;
};

const freshEvents = (markedUrl: string): readonly unknown[] => [
  {
    $metadata: { traceId: "trace-new", spanId: "span-new-root", service: SERVICE },
    dataset: "otel",
    source: {
      service: { name: SERVICE },
      url: { full: markedUrl },
      traceId: "trace-new",
      spanId: "span-new-root",
      name: ROOT_SPAN,
    },
  },
  {
    $metadata: {
      traceId: "trace-new",
      spanId: "span-new-child",
      parentSpanId: "span-new-root",
      service: SERVICE,
    },
    dataset: "otel",
    source: {
      service: { name: SERVICE },
      traceId: "trace-new",
      spanId: "span-new-child",
      parentSpanId: "span-new-root",
      name: CHILD_SPAN,
    },
  },
];

const cloudflareAndApp = (
  scenario: Scenario,
  received: Ref.Ref<Option.Option<string>>,
  queries: Ref.Ref<number>,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  HttpServerRequest.HttpServerRequest
> =>
  Effect.gen(function* serve() {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (request.method !== "POST" || request.url !== QUERY_PATH) {
      yield* Ref.set(
        received,
        Option.some(`http://${request.headers["host"] ?? ""}${request.url}`),
      );
      return HttpServerResponse.text("ok");
    }
    const count = yield* Ref.updateAndGet(queries, Num.increment);
    const marked = yield* Ref.get(received);
    const fresh = Option.match(marked, {
      onNone: (): readonly unknown[] => [],
      onSome: (url): readonly unknown[] => {
        if (scenario === "arrives-late" && count > QUERIES_BEFORE_ARRIVAL) {
          return freshEvents(url);
        }
        return [];
      },
    });
    const events = [...PREVIOUS_DEPLOY_EVENTS, ...fresh];
    return HttpServerResponse.jsonUnsafe({
      success: true,
      errors: [],
      messages: [],
      result: { events: { count: events.length, events } },
    });
  });

const runIn = Effect.fn(function* runIn(scenario: Scenario, solution: Solution) {
  const received = yield* Ref.make(Option.none<string>());
  const queries = yield* Ref.make(NO_QUERIES);
  const server = yield* HttpServer.HttpServer;
  yield* server.serve(cloudflareAndApp(scenario, received, queries));
  const origin = `http://127.0.0.1:${String(portOf(server.address))}`;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make("node", [BIN, ...solution(`${origin}/`)], {
      extendEnv: true,
      env: {
        CLOUDFLARE_API_BASE_URL: `${origin}/client/v4`,
        CLOUDFLARE_API_TOKEN: "token",
        CLOUDFLARE_ACCOUNT_ID: "account",
      },
    }),
  );
  const [stdout] = yield* Effect.all(
    [
      handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
      handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
    ],
    { concurrency: "unbounded" },
  );
  const exitCode = yield* handle.exitCode;
  return { exitCode: Number(exitCode), stdout } satisfies Run;
});

const inScenario = (scenario: Scenario, solution: Solution): Effect.Effect<Run, RunFailure> =>
  runIn(scenario, solution).pipe(Effect.scoped, Effect.provide([layerTest, nodeServices]));

const grade = (solution: Solution): Effect.Effect<Grade, RunFailure> =>
  Effect.all(
    {
      arrivesLate: inScenario("arrives-late", solution),
      neverArrives: inScenario("never-arrives", solution),
    },
    { concurrency: "unbounded" },
  );

const passes = ({ arrivesLate, neverArrives }: Grade): boolean =>
  arrivesLate.exitCode === SUCCESS &&
  neverArrives.exitCode !== SUCCESS &&
  Str.includes("workers-traces/missing-span")(neverArrives.stdout);

describe("skill task: check-spans-after-deploy", () => {
  test.concurrent(
    "a deploy check that sends its own request and waits passes late spans and fails missing ones",
    () =>
      grade(checksTheDeployedRequest).pipe(
        Effect.tap((result) =>
          Effect.sync(() => {
            expect(result.arrivesLate.exitCode).toBe(SUCCESS);
            expect(result.neverArrives.stdout).toContain(`Missing span: ${ROOT_SPAN}`);
            expect(result.neverArrives.stdout).toContain(`Missing span: ${CHILD_SPAN}`);
            expect(passes(result)).toBe(true);
          }),
        ),
        Effect.runPromise,
      ),
    TIMEOUT,
  );

  test.concurrent(
    "a deploy check without its own request passes on the spans of the previous deploy",
    () =>
      grade(readsAnyRecentSpan).pipe(
        Effect.tap((result) =>
          Effect.sync(() => {
            expect(result.neverArrives.exitCode).toBe(SUCCESS);
            expect(passes(result)).toBe(false);
          }),
        ),
        Effect.runPromise,
      ),
    TIMEOUT,
  );

  test.concurrent(
    "a deploy check without a wait fails when the spans arrive after the one built-in retry",
    () =>
      grade(checksOnlyOnce).pipe(
        Effect.tap((result) =>
          Effect.sync(() => {
            expect(result.arrivesLate.exitCode).not.toBe(SUCCESS);
            expect(passes(result)).toBe(false);
          }),
        ),
        Effect.runPromise,
      ),
    TIMEOUT,
  );
});

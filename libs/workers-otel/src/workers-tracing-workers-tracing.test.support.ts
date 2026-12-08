import { createRequire } from "node:module";

import { receivedLogs, waitForLogs, waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import type { ReceivedLogRecord, ReceivedSpan } from "@r_masseater/workers-otel/vitest-otlp";
import { tailRuntimeEnv, tailWorker } from "@r_masseater/workers-otel/vitest-otlp/workers";
import { Array, Effect, Option, Predicate, String, pipe } from "effect";
import type { Cause } from "effect";
import { Miniflare } from "miniflare";
import { build } from "vite-plus";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

/** Resolver for locating the fixture Worker's source relative to this file. */
const require = createRequire(import.meta.url);

/**
 * Path of the fixture Worker that the tracing tests bundle.
 * @hime5 workers-otel.test.workers-tracing.fixture
 */
const FIXTURE = require.resolve("./workers-tracing-fixture.test.support.ts");

/**
 * Entry module re-exporting the bundled fixture as the Worker's default handler.
 * @hime5 workers-otel.test.workers-tracing.fixture-handler
 */
const FIXTURE_HANDLER = `export { worker as default } from "./fixture.mjs";`;

/**
 * HTTP status the fixture answers with for a redirect route.
 * @hime5 workers-otel.test.workers-tracing.temporary-redirect
 */
export const TEMPORARY_REDIRECT = 307;

/**
 * HTTP status the fixture answers with for an unknown route.
 * @hime5 workers-otel.test.workers-tracing.not-found
 */
export const NOT_FOUND = 404;

/**
 * Export conditions used to resolve packages as workerd would.
 * @hime5 workers-otel.test.workers-tracing.worker-conditions
 */
const WORKER_CONDITIONS = ["workerd", "worker", "browser", "import", "default"];

/**
 * Builds the fixture Worker into one ES module for Miniflare.
 * @hime5 workers-otel.test.workers-tracing.bundle
 */
const bundle = Effect.promise(() =>
  build({
    configFile: false,
    logLevel: "silent",
    resolve: { conditions: WORKER_CONDITIONS },
    ssr: { noExternal: true, target: "webworker", resolve: { conditions: WORKER_CONDITIONS } },
    build: {
      write: false,
      minify: false,
      target: "esnext",
      ssr: FIXTURE,
      rolldownOptions: { external: [/^cloudflare:/u, /^node:/u], output: { format: "es" } },
    },
  }),
).pipe(
  Effect.map((output) =>
    pipe(
      Array.head(Array.ensure(output)),
      Option.filter(Predicate.hasProperty("output")),
      Option.map((result) => result.output),
      Option.filter(Predicate.isIterable),
      Option.flatMap((chunks) => Array.head(Array.fromIterable(chunks))),
      Option.filter(Predicate.hasProperty("code")),
      Option.map((chunk) => chunk.code),
      Option.filter(Predicate.isString),
    ),
  ),
  Effect.flatMap(Effect.fromOption),
);

/**
 * Scoped Miniflare running the fixture Worker with a KV namespace and a tail Worker forwarding its
 * telemetry.
 * @hime5 workers-otel.test.workers-tracing.with-miniflare
 */
export const withMiniflare = Effect.acquireRelease(
  Effect.all([bundle, tailWorker({ serviceName: "app" })], { concurrency: 1 }).pipe(
    Effect.map(
      ([script, tail]) =>
        new Miniflare({
          unsafeRuntimeEnv: tailRuntimeEnv,
          workers: [
            {
              name: "app",
              modules: [
                { type: "ESModule", path: "worker.mjs", contents: FIXTURE_HANDLER },
                { type: "ESModule", path: "fixture.mjs", contents: script },
              ],
              compatibilityDate: COMPATIBILITY_DATE,
              kvNamespaces: ["CACHE"],
              streamingTails: [tail.name],
            },
            tail,
          ],
        }),
    ),
  ),
  (miniflare) => Effect.promise(() => miniflare.dispose()),
);

/** Fetches a path from the fixture without following redirects and gives the response status. */
export const statusOf = (miniflare: Miniflare, path: string): Effect.Effect<number> =>
  Effect.promise(() =>
    miniflare.dispatchFetch(`http://localhost${path}`, { redirect: "manual" }),
  ).pipe(Effect.map((response) => response.status));

/** Logs of a trace that report a failed request. */
export const failureLogs = (
  traceId: string,
): Effect.Effect<readonly ReceivedLogRecord[], WaitError> =>
  receivedLogs.pipe(
    Effect.map(
      Array.filter(
        (record) =>
          record.traceId === traceId &&
          Predicate.isString(record.body) &&
          pipe(record.body, String.includes("request failed")),
      ),
    ),
  );

/** Fetches a path from the fixture and gives the response body. */
export const get = (miniflare: Miniflare, path: string): Effect.Effect<string> =>
  Effect.promise(() => miniflare.dispatchFetch(`http://localhost${path}`)).pipe(
    Effect.flatMap((response) => Effect.promise(() => response.text())),
  );

/** Ways waiting for exported telemetry can fail. */
export type WaitError = Effect.Error<ReturnType<typeof waitForSpans>> | Cause.NoSuchElementError;

/** Waits for the first exported span matching a condition. */
export const oneSpan = (
  where: (span: ReceivedSpan) => boolean,
): Effect.Effect<ReceivedSpan, WaitError> =>
  waitForSpans({ where }).pipe(Effect.flatMap((spans) => Effect.fromOption(Array.head(spans))));

/**
 * Spans and logs one cached greeting request produces, from the fetch root down to the KV write.
 */
export interface RequestTree {
  readonly root: ReceivedSpan;
  readonly put: ReceivedSpan;
  readonly kv: ReceivedSpan;
  readonly log: readonly ReceivedLogRecord[];
}

/** Waits for the full span tree and cache log of a greeting request by its key. */
export const requestTree = (key: string): Effect.Effect<RequestTree, WaitError> =>
  Effect.gen(function* tree() {
    const save = yield* oneSpan(
      (span) => span.name === "greeting.save" && span.attributes["greeting.key"] === key,
    );
    const root = yield* oneSpan(
      (span) => span.name === "fetch" && span.spanId === save.parentSpanId,
    );
    const put = yield* oneSpan(
      (span) => span.name === "greeting.put" && span.parentSpanId === save.spanId,
    );
    const kv = yield* oneSpan((span) => span.name === "kv_put" && span.parentSpanId === put.spanId);
    const log = yield* waitForLogs({
      where: (record) =>
        Predicate.isString(record.body) && pipe(record.body, String.includes(`cached ${key}`)),
    });
    return { root, put, kv, log };
  });

/** Sends another request for a key and waits for its cache log. */
export const laterRequest = (miniflare: Miniflare, key: string): ReturnType<typeof waitForLogs> =>
  get(miniflare, `/${key}`).pipe(
    Effect.andThen(
      waitForLogs({
        where: (record) =>
          Predicate.isString(record.body) && pipe(record.body, String.includes(`cached ${key}`)),
      }),
    ),
  );

/** Status of each span, for comparing outcomes in assertions. */
export const statuses = (spans: readonly ReceivedSpan[]): readonly ReceivedSpan["status"][] =>
  pipe(
    spans,
    Array.map((span) => span.status),
  );

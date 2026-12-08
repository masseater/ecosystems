import { createRequire } from "node:module";

import { receivedLogs, waitForLogs, waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import type { ReceivedLogRecord, ReceivedSpan } from "@r_masseater/workers-otel/vitest-otlp";
import { tailRuntimeEnv, tailWorker } from "@r_masseater/workers-otel/vitest-otlp/workers";
import { Array, Effect, Option, Predicate, String, pipe } from "effect";
import type { Cause } from "effect";
import { Miniflare } from "miniflare";
import { build } from "vite-plus";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

const require = createRequire(import.meta.url);

/** @hime5 workers-otel.test.workers-tracing.fixture Path of the fixture Worker that the tracing tests bundle. */
const FIXTURE = require.resolve("./workers-tracing-fixture.test.support.ts");

/** @hime5 workers-otel.test.workers-tracing.fixture-handler Entry module re-exporting the bundled fixture as the Worker's default handler. */
const FIXTURE_HANDLER = `export { worker as default } from "./fixture.mjs";`;

/** @hime5 workers-otel.test.workers-tracing.temporary-redirect HTTP status the fixture answers with for a redirect route. */
export const TEMPORARY_REDIRECT = 307;

/** @hime5 workers-otel.test.workers-tracing.not-found HTTP status the fixture answers with for an unknown route. */
export const NOT_FOUND = 404;

/** @hime5 workers-otel.test.workers-tracing.worker-conditions Export conditions used to resolve packages as workerd would. */
const WORKER_CONDITIONS = ["workerd", "worker", "browser", "import", "default"];

/** @hime5 workers-otel.test.workers-tracing.bundle Builds the fixture Worker into one ES module for Miniflare. */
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

/** @hime5 workers-otel.test.workers-tracing.with-miniflare Scoped Miniflare running the fixture Worker with a KV namespace and a tail Worker forwarding its telemetry. */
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

export const statusOf = (miniflare: Miniflare, path: string): Effect.Effect<number> =>
  Effect.promise(() =>
    miniflare.dispatchFetch(`http://localhost${path}`, { redirect: "manual" }),
  ).pipe(Effect.map((response) => response.status));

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

export const get = (miniflare: Miniflare, path: string): Effect.Effect<string> =>
  Effect.promise(() => miniflare.dispatchFetch(`http://localhost${path}`)).pipe(
    Effect.flatMap((response) => Effect.promise(() => response.text())),
  );

export type WaitError = Effect.Error<ReturnType<typeof waitForSpans>> | Cause.NoSuchElementError;

export const oneSpan = (
  where: (span: ReceivedSpan) => boolean,
): Effect.Effect<ReceivedSpan, WaitError> =>
  waitForSpans({ where }).pipe(Effect.flatMap((spans) => Effect.fromOption(Array.head(spans))));

export interface RequestTree {
  readonly root: ReceivedSpan;
  readonly put: ReceivedSpan;
  readonly kv: ReceivedSpan;
  readonly log: readonly ReceivedLogRecord[];
}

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

export const laterRequest = (miniflare: Miniflare, key: string): ReturnType<typeof waitForLogs> =>
  get(miniflare, `/${key}`).pipe(
    Effect.andThen(
      waitForLogs({
        where: (record) =>
          Predicate.isString(record.body) && pipe(record.body, String.includes(`cached ${key}`)),
      }),
    ),
  );

export const statuses = (spans: readonly ReceivedSpan[]): readonly ReceivedSpan["status"][] =>
  pipe(
    spans,
    Array.map((span) => span.status),
  );

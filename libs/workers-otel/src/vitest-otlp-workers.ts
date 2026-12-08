import { fileURLToPath } from "node:url";

import { Array, Effect, Option, Predicate, Schema, pipe } from "effect";
import { build } from "vite-plus";

import type { ReceiverNotRunning } from "./vitest-otlp-current-receiver.ts";
import { currentReceiver } from "./vitest-otlp-current-receiver.ts";

/** Local alias of the Schema tagged error constructor used to declare the bundling failure. */
const taggedError = Schema.TaggedError;

export class TailWorkerBuildFailed extends taggedError<
  TailWorkerBuildFailed,
  { readonly brand: unique symbol }
>()("TailWorkerBuildFailed", { message: Schema.String }) {}

/**
 * Miniflare worker definition of a tail worker that forwards traces of the tested Worker to the
 * receiver.
 */
export interface TailWorker {
  name: string;
  compatibilityDate: string;
  modules: { type: "ESModule"; path: string; contents: string }[];
  bindings: Record<string, string>;
}

/** Name, compatibility date and service name to give the tail worker instead of the defaults. */
export interface TailWorkerOptions {
  readonly name?: string;
  readonly compatibilityDate?: string;
  readonly serviceName?: string;
}

/**
 * Bindings that turn off direct OTLP export in the tested Worker, so its telemetry goes only
 * through the tail worker.
 * @hime5 workers-otel.vitest-otlp-workers.tail-runtime-env
 */
export const tailRuntimeEnv: Record<string, string> = { OTEL_EXPORTER_OTLP_ENDPOINT: "" };

/**
 * Worker name of the tail worker in Miniflare unless the caller names it.
 * @hime5 workers-otel.vitest-otlp-workers.default-name
 */
const DEFAULT_NAME = "vitest-otlp-tail";

/**
 * OpenTelemetry service name the forwarded telemetry carries unless the caller sets one.
 * @hime5 workers-otel.vitest-otlp-workers.default-service-name
 */
const DEFAULT_SERVICE_NAME = "worker";

/**
 * Workers runtime compatibility date of the tail worker unless the caller sets one.
 * @hime5 workers-otel.vitest-otlp-workers.default-compatibility-date
 */
const DEFAULT_COMPATIBILITY_DATE = "2026-07-01";

/**
 * Package export holding the tail worker source that gets bundled.
 * @hime5 workers-otel.vitest-otlp-workers.entry
 */
const ENTRY = "@r_masseater/workers-otel/vitest-otlp/tail-worker";

/**
 * Export conditions used to resolve dependencies as the Workers runtime would.
 * @hime5 workers-otel.vitest-otlp-workers.worker-conditions
 */
const WORKER_CONDITIONS = ["workerd", "worker", "browser", "import", "default"];

/** Builds the error reported when the tail worker cannot be bundled. */
const failed = (message: string): TailWorkerBuildFailed => TailWorkerBuildFailed.make({ message });

/** Extracts the code of the first output chunk from a Vite build result. */
const chunkCode = (output: unknown): Option.Option<string> =>
  pipe(
    Array.head(Array.ensure(output)),
    Option.filter(Predicate.hasProperty("output")),
    Option.map((result) => result.output),
    Option.filter(Predicate.isIterable),
    Option.flatMap((chunks) => Array.head(Array.fromIterable(chunks))),
    Option.filter(Predicate.hasProperty("code")),
    Option.map((chunk) => chunk.code),
    Option.filter(Predicate.isString),
  );

/**
 * Bundles the tail worker into one ES module in memory with Vite.
 * @hime5 workers-otel.vitest-otlp-workers.bundle
 */
const bundle: Effect.Effect<string, TailWorkerBuildFailed> = Effect.tryPromise({
  try: () =>
    build({
      configFile: false,
      logLevel: "silent",
      resolve: { conditions: WORKER_CONDITIONS },
      build: {
        write: false,
        minify: false,
        target: "esnext",
        lib: {
          entry: fileURLToPath(import.meta.resolve(ENTRY)),
          formats: ["es"],
          fileName: "tail",
        },
      },
    }),
  catch: (cause) => failed(`Bundling the tail worker failed: ${String(cause)}`),
}).pipe(
  Effect.flatMap((output) =>
    Effect.fromOption(chunkCode(output)).pipe(
      Effect.mapError(() => failed("Bundling the tail worker produced no code.")),
    ),
  ),
  Effect.withSpan("vitest-otlp.tail-worker.bundle"),
);

/**
 * Builds the Miniflare definition of a tail worker that sends the tested Worker's telemetry to this
 * test file's receiver.
 */
export const tailWorker = ({
  name = DEFAULT_NAME,
  compatibilityDate = DEFAULT_COMPATIBILITY_DATE,
  serviceName = DEFAULT_SERVICE_NAME,
}: TailWorkerOptions = {}): Effect.Effect<TailWorker, TailWorkerBuildFailed | ReceiverNotRunning> =>
  Effect.all([bundle, currentReceiver], { concurrency: 1 }).pipe(
    Effect.map(([contents, receiver]) => ({
      name,
      compatibilityDate,
      modules: [{ type: "ESModule", path: "tail-to-otlp.mjs", contents }],
      bindings: {
        OTEL_EXPORTER_OTLP_ENDPOINT: receiver.address.httpEndpoint,
        OTEL_SERVICE_NAME: serviceName,
      },
    })),
  );

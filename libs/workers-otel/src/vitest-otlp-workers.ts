import { fileURLToPath } from "node:url";

import { Array, Effect, Option, Predicate, Schema, pipe } from "effect";
import { build } from "vite-plus";

import type { ReceiverNotRunning } from "./vitest-otlp-current-receiver.ts";
import { currentReceiver } from "./vitest-otlp-current-receiver.ts";

const taggedError = Schema.TaggedError;

export class TailWorkerBuildFailed extends taggedError<
  TailWorkerBuildFailed,
  { readonly brand: unique symbol }
>()("TailWorkerBuildFailed", { message: Schema.String }) {}

export interface TailWorker {
  name: string;
  compatibilityDate: string;
  modules: { type: "ESModule"; path: string; contents: string }[];
  bindings: Record<string, string>;
}

export interface TailWorkerOptions {
  readonly name?: string;
  readonly compatibilityDate?: string;
  readonly serviceName?: string;
}

/** @hime5 workers-otel.vitest-otlp-workers.tail-runtime-env Bindings that turn off direct OTLP export in the tested Worker, so its telemetry goes only through the tail worker. */
export const tailRuntimeEnv: Record<string, string> = { OTEL_EXPORTER_OTLP_ENDPOINT: "" };

/** @hime5 workers-otel.vitest-otlp-workers.default-name Worker name of the tail worker in Miniflare unless the caller names it. */
const DEFAULT_NAME = "vitest-otlp-tail";

/** @hime5 workers-otel.vitest-otlp-workers.default-service-name OpenTelemetry service name the forwarded telemetry carries unless the caller sets one. */
const DEFAULT_SERVICE_NAME = "worker";

/** @hime5 workers-otel.vitest-otlp-workers.default-compatibility-date Workers runtime compatibility date of the tail worker unless the caller sets one. */
const DEFAULT_COMPATIBILITY_DATE = "2026-07-01";

/** @hime5 workers-otel.vitest-otlp-workers.entry Package export holding the tail worker source that gets bundled. */
const ENTRY = "@r_masseater/workers-otel/vitest-otlp/tail-worker";

/** @hime5 workers-otel.vitest-otlp-workers.worker-conditions Export conditions used to resolve dependencies as the Workers runtime would. */
const WORKER_CONDITIONS = ["workerd", "worker", "browser", "import", "default"];

const failed = (message: string): TailWorkerBuildFailed => TailWorkerBuildFailed.make({ message });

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

/** @hime5 workers-otel.vitest-otlp-workers.bundle Bundles the tail worker into one ES module in memory with Vite. */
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

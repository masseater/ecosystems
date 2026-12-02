import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Duration, Effect, ManagedRuntime, Option, Path, pipe } from "effect";
import type { FileSystem } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import { truncate } from "#/entities/text/index.ts";
import { startServer } from "#/features/start-server/index.ts";
import { probe, withClient } from "#/shared/api/index.ts";
import type { ModelClient, ModelKey, Status } from "#/shared/api/index.ts";
import { resolveLocation } from "#/shared/config/index.ts";
import type { LocationOptions } from "#/shared/config/index.ts";

export { asDocument, asQuery, dot } from "#/entities/text/index.ts";
export type { Document } from "#/entities/text/index.ts";

export const EMBEDDING_GEMMA_2 = {
  model: "onnx-community/embeddinggemma-2-ONNX",
  dtype: "q4",
  dimensions: 768,
} as const;

export interface ServerOptions extends LocationOptions {
  readonly timeoutMillis?: number;
  readonly idleMillis?: number;
  readonly engine?: string;
}

export interface ModelOptions extends ServerOptions {
  readonly model?: string;
  readonly dtype?: string;
}

export interface EmbedOptions extends ModelOptions {
  readonly texts: readonly string[];
  readonly dimensions?: number;
  readonly maxTokens?: number;
  readonly batchSize?: number;
}

const DEFAULT_TIMEOUT_MILLIS = 30_000;
const DEFAULT_IDLE_MILLIS = 900_000;
const DEFAULT_MAX_TOKENS = 512;
const DEFAULT_BATCH_SIZE = 8;
const SERVER_ENTRY = "server";

const node = ManagedRuntime.make(nodeServices);

const serverEntry = Effect.fnUntraced(function* serverEntry() {
  const path = yield* Path.Path;
  const here = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.join(path.dirname(here), `${SERVER_ENTRY}${path.extname(here)}`);
});

const callServer = Effect.fnUntraced(function* callServer<Value, Failure>(
  options: ServerOptions,
  use: (client: ModelClient) => Effect.Effect<Value, Failure>,
) {
  const location = yield* resolveLocation(options);
  const server = yield* serverEntry();
  const services = yield* Effect.context<
    FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
  >();
  const start = yield* Effect.cached(
    startServer(location, {
      server,
      idleMillis: options.idleMillis ?? DEFAULT_IDLE_MILLIS,
      engine: Option.fromNullishOr(options.engine),
    }).pipe(Effect.provideContext(services), Effect.orDie),
  );
  return yield* withClient({ socket: location.socket, onOpenError: Option.some(start), use });
});

const using = <Value, Failure>(
  options: ServerOptions,
  use: (client: ModelClient) => Effect.Effect<Value, Failure>,
): Promise<Value> => {
  const timeout = Duration.millis(options.timeoutMillis ?? DEFAULT_TIMEOUT_MILLIS);
  return node.runPromise(callServer(options, use).pipe(Effect.timeout(timeout)));
};

const keyOf = (options: ModelOptions): ModelKey => ({
  model: options.model ?? EMBEDDING_GEMMA_2.model,
  dtype: options.dtype ?? EMBEDDING_GEMMA_2.dtype,
});

export const embed = (options: EmbedOptions): Promise<readonly (readonly number[])[]> => {
  const key = keyOf(options);
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  const toDimensions = truncate(options.dimensions ?? EMBEDDING_GEMMA_2.dimensions);
  const batches = Arr.chunksOf(options.texts, options.batchSize ?? DEFAULT_BATCH_SIZE);
  const flatten = (
    vectors: readonly (readonly (readonly number[])[])[],
  ): readonly (readonly number[])[] => pipe(vectors, Arr.flatten, Arr.map(toDimensions));
  const embedAll = (
    client: ModelClient,
  ): Effect.Effect<readonly (readonly number[])[], unknown> => {
    const embedBatch = (texts: readonly string[]): ReturnType<ModelClient["Embed"]> =>
      client.Embed({ ...key, texts, maxTokens });
    return Effect.forEach(batches, embedBatch, { concurrency: 1 }).pipe(Effect.map(flatten));
  };
  return using(options, embedAll);
};

export const prepare = (options: ModelOptions): Promise<void> =>
  using(options, (client) => client.Load(keyOf(options)));

export const warm = (options: ModelOptions): Promise<void> =>
  using(options, (client) => client.Warm(keyOf(options)));

export type ServerState = { readonly running: false } | ({ readonly running: true } & Status);

const stateOf = (found: Option.Option<Status>): ServerState =>
  Option.match(found, {
    onNone: (): ServerState => ({ running: false }),
    onSome: (running): ServerState => ({ running: true, ...running }),
  });

export const status = (options: LocationOptions): Promise<ServerState> =>
  node.runPromise(
    resolveLocation(options).pipe(
      Effect.flatMap((location) => probe(location.socket)),
      Effect.map(stateOf),
    ),
  );

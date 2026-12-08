import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Duration, Effect, ManagedRuntime, Option, Path, pipe } from "effect";
import type { FileSystem } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import { truncate } from "#/embedding/index.ts";
import { probe, withClient, resolveLocation } from "#/model-server/index.ts";
import type { ModelClient, ModelKey, Status, LocationOptions } from "#/model-server/index.ts";
import { startServer } from "#/start-server/index.ts";

export { asDocument, asQuery, dot } from "#/embedding/index.ts";
export type { Document } from "#/embedding/index.ts";

/** @hime5 node-repo.model-server.embedding-gemma-2 Default embedding model, its quantization and vector size used when callers name no model. */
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

/** @hime5 node-repo.model-server.default-timeout-millis How long a call to the model server may take when the caller sets no limit. */
const DEFAULT_TIMEOUT_MILLIS = 30_000;

/** @hime5 node-repo.model-server.default-idle-millis How long the model server stays up without requests before it exits, unless the caller says otherwise. */
const DEFAULT_IDLE_MILLIS = 900_000;

/** @hime5 node-repo.model-server.default-max-tokens Token count each text is cut to before embedding when the caller sets no limit. */
const DEFAULT_MAX_TOKENS = 512;

/** @hime5 node-repo.model-server.default-batch-size Number of texts sent to the server in one embedding request when the caller sets no size. */
const DEFAULT_BATCH_SIZE = 8;

/** @hime5 node-repo.model-server.server-entry Package export of the script that runs the model server as its own process. */
const SERVER_ENTRY = "@r_masseater/node-repo/model-server/process";

/** @hime5 node-repo.model-server.node-runtime Runtime with the Node.js services that the promise-returning functions of this module run their effects on. */
const node = ManagedRuntime.make(nodeServices);

const serverEntry = Effect.fnUntraced(function* serverEntry() {
  const path = yield* Path.Path;
  return yield* path.fromFileUrl(new URL(import.meta.resolve(SERVER_ENTRY)));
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

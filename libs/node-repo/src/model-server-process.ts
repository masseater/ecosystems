import { Duration, Effect, Layer, Option, Predicate, Schema } from "effect";
import type { FileSystem, Path } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import { transformersEngine } from "#/load-transformers/index.ts";
import type { Engine } from "#/model-engine/index.ts";
import { ModelServerError } from "#/model-server/index.ts";
import { runMainWith } from "#/run-main/index.ts";
import { serve } from "#/serve-models/index.ts";
import { ServerArguments } from "#/start-server/index.ts";

/** @hime5 node-repo.model-server-process.argument-index Position in the process argv where the parent passes the JSON-encoded server settings, after the Node executable and the script path. */
const ARGUMENT_INDEX = 2;

/** @hime5 node-repo.model-server-process.options Decodes the settings the starting process handed over, failing when the argument is missing or malformed. */
const options = Schema.decodeUnknownEffect(Schema.fromJsonString(ServerArguments))(
  globalThis.process.argv[ARGUMENT_INDEX],
);

const isEngineModule = (value: unknown): value is { readonly layer: Layer.Layer<Engine> } =>
  Predicate.hasProperty(value, "layer") && Layer.isLayer(value.layer);

const importModule = (path: string): Promise<unknown> => import(path);

const importFailed =
  (path: string) =>
  (cause: unknown): ModelServerError =>
    ModelServerError.make({ message: `importing ${path} failed: ${String(cause)}` });

const engineModule = (path: string): Layer.Layer<Engine, ModelServerError> =>
  Layer.unwrap(
    Effect.tryPromise({ try: () => importModule(path), catch: importFailed(path) }).pipe(
      Effect.filterOrFail(isEngineModule, () =>
        ModelServerError.make({ message: `${path} exports no engine layer` }),
      ),
      Effect.map((found) => found.layer),
    ),
  );

const engineOf = ({
  cache,
  engine: module,
}: typeof ServerArguments.Type): Layer.Layer<
  Engine,
  ModelServerError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Option.match(Option.fromNullishOr(module), {
    onNone: () => transformersEngine(cache),
    onSome: engineModule,
  });

/** @hime5 node-repo.model-server-process.engine Inference engine Layer chosen from the decoded startup settings. */
const engine = Layer.unwrap(options.pipe(Effect.map(engineOf)));

/** @hime5 node-repo.model-server-process.program Serves models on the requested socket until the server stays idle for the configured time. */
const program = options.pipe(
  Effect.flatMap(({ socket, cache, idleMillis }) =>
    serve({ location: { socket, cache }, idle: Duration.millis(idleMillis) }),
  ),
  Effect.scoped,
);

runMainWith({ serviceName: "model-server", services: engine })(program);

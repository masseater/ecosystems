import { Duration, Effect, Layer, Option, Predicate, Schema } from "effect";
import type { FileSystem, Path } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import { transformersEngine } from "#/load-transformers/index.ts";
import type { Engine } from "#/model-engine/index.ts";
import { ModelServerError } from "#/model-server/index.ts";
import { runMainWith } from "#/run-main/index.ts";
import { serve } from "#/serve-models/index.ts";
import { ServerArguments } from "#/start-server/index.ts";

/**
 * Position in the process argv where the parent passes the JSON-encoded server settings, after the
 * Node executable and the script path.
 * @hime5 node-repo.model-server-process.argument-index
 */
const ARGUMENT_INDEX = 2;

/**
 * Decodes the settings the starting process handed over, failing when the argument is missing or
 * malformed.
 * @hime5 node-repo.model-server-process.options
 */
const options = Schema.decodeUnknownEffect(Schema.fromJsonString(ServerArguments))(
  globalThis.process.argv[ARGUMENT_INDEX],
);

/** Recognizes an imported module that exports a Layer providing an inference engine. */
const isEngineModule = (value: unknown): value is { readonly layer: Layer.Layer<Engine> } =>
  Predicate.hasProperty(value, "layer") && Layer.isLayer(value.layer);

/** Dynamically loads a custom engine module from a file path given at startup. */
const importModule = (path: string): Promise<unknown> => import(path);

/** Turns a rejected dynamic import into a model server error that names the path. */
const importFailed =
  (path: string) =>
  (cause: unknown): ModelServerError =>
    ModelServerError.make({ message: `importing ${path} failed: ${String(cause)}` });

/** Builds the engine Layer from a custom module, failing when the module exports none. */
const engineModule = (path: string): Layer.Layer<Engine, ModelServerError> =>
  Layer.unwrap(
    Effect.tryPromise({ try: () => importModule(path), catch: importFailed(path) }).pipe(
      Effect.filterOrFail(isEngineModule, () =>
        ModelServerError.make({ message: `${path} exports no engine layer` }),
      ),
      Effect.map((found) => found.layer),
    ),
  );

/**
 * Chooses the custom engine module when one was given and the bundled transformers engine
 * otherwise.
 */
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

/**
 * Inference engine Layer chosen from the decoded startup settings.
 * @hime5 node-repo.model-server-process.engine
 */
const engine = Layer.unwrap(options.pipe(Effect.map(engineOf)));

/**
 * Serves models on the requested socket until the server stays idle for the configured time.
 * @hime5 node-repo.model-server-process.program
 */
const program = options.pipe(
  Effect.flatMap(({ socket, cache, idleMillis }) =>
    serve({ location: { socket, cache }, idle: Duration.millis(idleMillis) }),
  ),
  Effect.scoped,
);

runMainWith({ serviceName: "model-server", services: engine })(program);

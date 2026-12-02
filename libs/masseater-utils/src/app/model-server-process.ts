import { Duration, Effect, Layer, Option, Predicate, Schema } from "effect";
import type { FileSystem, Path } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import type { Engine } from "#/entities/model-engine/index.ts";
import { transformersEngine } from "#/features/load-transformers/index.ts";
import { runMainWith } from "#/features/run-main/index.ts";
import { serve } from "#/features/serve-models/index.ts";
import { ServerArguments } from "#/features/start-server/index.ts";
import { ModelServerError } from "#/shared/api/model-server/index.ts";

const ARGUMENT_INDEX = 2;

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

const engine = Layer.unwrap(options.pipe(Effect.map(engineOf)));

const program = options.pipe(
  Effect.flatMap(({ socket, cache, idleMillis }) =>
    serve({ location: { socket, cache }, idle: Duration.millis(idleMillis) }),
  ),
  Effect.scoped,
);

runMainWith({ serviceName: "model-server", services: engine })(program);

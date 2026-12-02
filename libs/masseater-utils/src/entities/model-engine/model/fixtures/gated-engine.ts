import { NodeFileSystem } from "@effect/platform-node-shared";
import { Duration, Effect, FileSystem, Layer, Schedule } from "effect";

import { Engine } from "#/entities/model-engine/index.ts";
import { ModelServerError } from "#/shared/api/model-server/index.ts";

const CHECK = Duration.millis(20);

export const layer = Layer.effect(
  Engine,
  Effect.gen(function* gatedEngine() {
    const fs = yield* FileSystem.FileSystem;
    return Engine.of({
      load: ({ model }) =>
        fs.exists(model).pipe(
          Effect.repeat({ schedule: Schedule.spaced(CHECK), until: (open) => open }),
          Effect.asVoid,
          Effect.mapError((cause) => ModelServerError.make({ message: String(cause) })),
        ),
      embed: ({ texts }) => Effect.succeed(texts.map((text) => [text.length])),
    });
  }),
).pipe(Layer.provide(NodeFileSystem.layer));

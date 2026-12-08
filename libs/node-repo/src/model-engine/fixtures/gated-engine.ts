import { NodeFileSystem } from "@effect/platform-node-shared";
import { Duration, Effect, FileSystem, Layer, Schedule } from "effect";

import { Engine } from "#/model-engine/index.ts";
import { ModelServerError } from "#/model-server/index.ts";

/** @hime5 node-repo.test.gated-engine.check-interval How often the gated engine looks whether its gate has opened. */
const CHECK = Duration.millis(20);

/** @hime5 node-repo.test.gated-engine.layer The model engine that holds each request until the test opens its gate. */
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

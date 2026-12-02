import { Duration, Effect, Layer } from "effect";

import { Engine } from "#/entities/model-engine/index.ts";

const WORK = Duration.millis(200);
const SECOND = 1;
const THIRD = 0;

export const layer = Layer.succeed(
  Engine,
  Engine.of({
    load: () => Effect.sleep(WORK),
    embed: ({ texts }) =>
      Effect.sleep(WORK).pipe(Effect.as(texts.map((text) => [text.length, SECOND, THIRD]))),
  }),
);

import { Duration, Effect, Layer } from "effect";

import { Engine } from "#/model-engine/index.ts";

/** @hime5 node-repo.test.fake-engine.work-delay */
const WORK = Duration.millis(200);

/** @hime5 node-repo.test.fake-engine.second-component */
const SECOND = 1;

/** @hime5 node-repo.test.fake-engine.third-component */
const THIRD = 0;

/** @hime5 node-repo.test.fake-engine.layer */
export const layer = Layer.succeed(
  Engine,
  Engine.of({
    load: () => Effect.sleep(WORK),
    embed: ({ texts }) =>
      Effect.sleep(WORK).pipe(Effect.as(texts.map((text) => [text.length, SECOND, THIRD]))),
  }),
);

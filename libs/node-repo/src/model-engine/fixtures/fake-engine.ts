import { Duration, Effect, Layer } from "effect";

import { Engine } from "#/model-engine/index.ts";

/** @hime5 node-repo.test.fake-engine.work-delay How long the fake model engine takes for each piece of work. */
const WORK = Duration.millis(200);

/** @hime5 node-repo.test.fake-engine.second-component Second component of the fake engine version. */
const SECOND = 1;

/** @hime5 node-repo.test.fake-engine.third-component Third component of the fake engine version. */
const THIRD = 0;

/** @hime5 node-repo.test.fake-engine.layer The fake model engine that tests provide in place of a real one. */
export const layer = Layer.succeed(
  Engine,
  Engine.of({
    load: () => Effect.sleep(WORK),
    embed: ({ texts }) =>
      Effect.sleep(WORK).pipe(Effect.as(texts.map((text) => [text.length, SECOND, THIRD]))),
  }),
);

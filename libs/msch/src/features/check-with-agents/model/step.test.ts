import { layer } from "@effect/vitest";
import type { AgentQuery } from "@r_masseater/masseater-utils/agent-query";
import { Array as Arr, Deferred, Effect, Exit, Fiber, Ref, String as Str } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vite-plus/test";

import { FixtureFiles, fixtureLayer } from "#/shared/lib/repository.test.support.ts";

import { Rebuttal } from "./answers.ts";
import { STEP_TIMEOUT, runStep } from "./step.ts";

const STEP = {
  stage: "hang",
  request: {
    directory: ".",
    prompt: "You rebut.",
    model: "model",
    effort: "high",
    tools: [],
    allowed: [],
    maxTurns: 1,
  },
  answer: Rebuttal,
  verify: Effect.succeed,
} as const;

const hangingQuery = Effect.gen(function* hangingQuery() {
  const prompts = yield* Ref.make<readonly string[]>([]);
  const asked = yield* Deferred.make<boolean>();
  const query: AgentQuery = (request) =>
    Ref.update(prompts, Arr.append(request.prompt)).pipe(
      Effect.andThen(Deferred.succeed(asked, true)),
      Effect.andThen(Effect.never),
    );
  return { query, prompts, asked };
});

const stopsAHangingQuery = Effect.gen(function* stopsAHangingQuery() {
  const fixtures = yield* FixtureFiles;
  const stateDirectory = yield* fixtures.makeTempDirectory;
  const { query, prompts, asked } = yield* hangingQuery;
  const running = yield* Effect.forkChild(runStep({ query, stateDirectory }, STEP));
  yield* Deferred.await(asked);
  yield* TestClock.adjust(STEP_TIMEOUT);
  const exit = yield* Fiber.await(running);
  const sent = yield* Ref.get(prompts);

  expect({
    failed: Exit.isFailure(exit),
    timedOut: Str.includes(`did not answer within ${STEP_TIMEOUT}`)(String(exit)),
    sent,
  }).toStrictEqual({ failed: true, timedOut: true, sent: [STEP.request.prompt] });
});

layer(fixtureLayer)("runStep", (it) => {
  it.effect("stops a query that does not answer in time without retrying it", () =>
    Effect.scoped(stopsAHangingQuery),
  );
});

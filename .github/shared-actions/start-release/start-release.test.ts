import { expect, test } from "vite-plus/test";

import { answered } from "#shared/runner.ts";

import { MAX_SUCCESSES, PATIENCE, isRepeating } from "./start-release.ts";
import type { ThisRun } from "./start-release.ts";

/** @hime5 ecosystems.test.start-release.this-run */
const THIS_RUN: ThisRun = { id: 100, title: "publish libs/fu4" };

/** @hime5 ecosystems.test.start-release.first-wait */
const FIRST_WAIT = 5000;

/** @hime5 ecosystems.test.start-release.some-waits */
const SOME_WAITS = 3;

/** @hime5 ecosystems.test.start-release.all-waits */
const ALL_WAITS = 6;

/** @hime5 ecosystems.test.start-release.growth */
const GROWTH = 2;

/** @hime5 ecosystems.test.start-release.never */
const NEVER = Number.POSITIVE_INFINITY;

/** @hime5 ecosystems.test.start-release.earlier */
interface Earlier {
  readonly title: string;
  readonly conclusion: string;
}

/** @hime5 ecosystems.test.start-release.ended-well */
const ENDED_WELL: Earlier = { title: THIS_RUN.title, conclusion: "success" };

const listed = (earlier: readonly Earlier[]): unknown => ({
  workflow_runs: [
    { id: THIS_RUN.id, display_title: THIS_RUN.title, conclusion: "success" },
    ...earlier.map(({ title, conclusion }, id) => ({ id, display_title: title, conclusion })),
  ],
});

const times = (count: number, run: Earlier): readonly Earlier[] =>
  Array.from({ length: count }, () => run);

/** @hime5 ecosystems.test.start-release.requests */
interface Requests {
  readonly outcome: string;
  readonly waits: readonly number[];
}

const requestsUntil = async (answeredAfter: number): Promise<Requests> => {
  const waits: number[] = [];
  const request = (): string => {
    if (waits.length < answeredAfter) {
      throw new Error("HTTP 502");
    }
    return "started";
  };
  const sleep = async (wait: number): Promise<void> => {
    waits.push(wait);
    await Promise.resolve();
  };
  const outcome = await answered(request, { ...PATIENCE, sleep }).catch(String);
  return { outcome, waits };
};

test("the runs of a workspace on one commit repeat when enough of them ended well before", () => {
  const enough = listed(times(MAX_SUCCESSES, ENDED_WELL));
  const [, ...fewer] = times(MAX_SUCCESSES, ENDED_WELL);

  expect(isRepeating(enough, THIS_RUN)).toBe(true);
  expect(isRepeating(listed(fewer), THIS_RUN)).toBe(false);
});

test("a run that failed, was cancelled or published another workspace does not count", () => {
  const others = [
    ...times(MAX_SUCCESSES, { ...ENDED_WELL, conclusion: "failure" }),
    ...times(MAX_SUCCESSES, { ...ENDED_WELL, conclusion: "cancelled" }),
    ...times(MAX_SUCCESSES, { ...ENDED_WELL, title: "publish libs/fu4-rules" }),
  ];

  expect(isRepeating(listed(others), THIS_RUN)).toBe(false);
});

const doubling = (count: number): readonly number[] =>
  Array.from({ length: count }, (_wait, index) => FIRST_WAIT * GROWTH ** index);

test("a request that GitHub refuses for a while is made again, each time after a wait twice as long", async () => {
  await expect(requestsUntil(SOME_WAITS)).resolves.toStrictEqual({
    outcome: "started",
    waits: doubling(SOME_WAITS),
  });
});

test("a request that GitHub refuses for five minutes fails the job", async () => {
  await expect(requestsUntil(NEVER)).resolves.toStrictEqual({
    outcome: "Error: HTTP 502",
    waits: doubling(ALL_WAITS),
  });
});

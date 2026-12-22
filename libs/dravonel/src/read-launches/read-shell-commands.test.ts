import { Array as Arr, String as Str, pipe } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { launchesIn } from "./index.ts";

/** @hime5 dravonel.test.read-shell-commands.remover */
const REMOVER = "rm";

/** @hime5 dravonel.test.read-shell-commands.removes-solutions */
const REMOVES_SOLUTIONS = {
  correct: (command: string): boolean =>
    pipe(
      launchesIn(command),
      Arr.some(({ program }) => program === REMOVER),
    ),
  matchesText: (command: string): boolean => pipe(command, Str.split(" "), Arr.contains(REMOVER)),
};

/** @hime5 dravonel.test.read-shell-commands.removing */
const REMOVING = ["rm a", "sudo rm a", "find . -delete", "ls | xargs rm", "sh -c 'rm a'"];

/** @hime5 dravonel.test.read-shell-commands.harmless */
const HARMLESS = ["echo rm", "git commit -m 'drop rm calls'", "ls"];

describe("skill task: read-shell-commands", () => {
  test("the launches tell every removal from every harmless line", () => {
    expect(pipe([...REMOVING, ...HARMLESS], Arr.filter(REMOVES_SOLUTIONS.correct))).toStrictEqual(
      REMOVING,
    );
  });

  test("looking for the word in the text misses removals and stops harmless lines", () => {
    expect(REMOVES_SOLUTIONS.matchesText("find . -delete")).toBe(false);
    expect(REMOVES_SOLUTIONS.matchesText("echo rm")).toBe(true);
  });
});

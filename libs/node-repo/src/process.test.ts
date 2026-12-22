import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Duration, Effect, Exit } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vite-plus/test";

import { CommandFailed } from "./command-failed.ts";
import { captured, finished, mustSucceed, outputOf, succeeds } from "./process.ts";

type Command = Parameters<typeof succeeds>[0];

/** @hime5 node-repo.test.process.force-kill-after */
const FORCE_KILL_AFTER = Duration.fromInputUnsafe("300 millis");

/** @hime5 node-repo.test.process.interrupt-after */
const INTERRUPT_AFTER = Duration.fromInputUnsafe("500 millis");

/** @hime5 node-repo.test.process.lingering-child */
const LINGERING_CHILD = Arr.join(
  [
    "require('child_process')",
    ".spawn('node', ['-e', \"process.on('SIGTERM', () => {}); setTimeout(() => {}, 3000)\"], { stdio: 'ignore' })",
    ".unref()",
  ],
  "",
);

/** @hime5 node-repo.test.process.lingering-force-kill-after */
const LINGERING_FORCE_KILL_AFTER = Duration.fromInputUnsafe("2 seconds");

/** @hime5 node-repo.test.process.lingering-limit */
const LINGERING_LIMIT = Duration.fromInputUnsafe("1 second");

const node = (script: string): Command => ({ command: "node", args: ["-e", script] });

/** @hime5 node-repo.test.process.returns-before-its-children */
const returnsBeforeItsChildren = Effect.gen(function* attached() {
  const command = {
    ...node(LINGERING_CHILD),
    detached: false,
    forceKillAfter: LINGERING_FORCE_KILL_AFTER,
  };
  const exit = yield* Effect.exit(mustSucceed(command).pipe(Effect.timeout(LINGERING_LIMIT)));

  expect(Exit.isSuccess(exit)).toBe(true);
}).pipe(TestClock.withLive);

layer(nodeServices)("commands", (it) => {
  it.effect("a command that exits with 0 succeeds", () =>
    Effect.gen(function* passes() {
      const passed = yield* succeeds(node("process.exit(0)"));

      expect(passed).toBe(true);
    }),
  );

  it.effect("a command that exits with 1 does not succeed", () =>
    Effect.gen(function* fails() {
      const passed = yield* succeeds(node("process.exit(1)"));

      expect(passed).toBe(false);
    }),
  );

  it.effect("a command that must succeed fails with CommandFailed", () =>
    Effect.gen(function* mustPass() {
      const error = yield* Effect.flip(mustSucceed(node("process.exit(2)")));

      expect(error).toBeInstanceOf(CommandFailed);
      expect(error.message).toContain("failed");
    }),
  );

  it.effect("the output of a command is trimmed", () =>
    Effect.gen(function* trimmed() {
      const output = yield* outputOf(node("console.log('  hello  ')"));

      expect(output).toBe("hello");
    }),
  );
});

layer(nodeServices)("command exits", (it) => {
  it.effect("a finished command reports its output and exit code without failing", () =>
    Effect.gen(function* reported() {
      const result = yield* finished(node("console.log('out'); process.exit(3)"));

      expect(result).toStrictEqual({ output: "out\n", code: 3 });
    }),
  );

  it.effect("a captured command reports its output and whether it passed without failing", () =>
    Effect.gen(function* reported() {
      const result = yield* captured({
        ...node("console.log('out'); console.error('err'); process.exit(3)"),
        output: "stdout",
      });

      expect(result).toStrictEqual({ valid: false, output: "out\n" });
    }),
  );

  it.effect("a captured command keeps stdout and stderr together by default", () =>
    Effect.gen(function* together() {
      const result = yield* captured(node("console.error('err')"));

      expect(result).toStrictEqual({ valid: true, output: "err\n" });
    }),
  );

  it.effect("a command that ignores SIGTERM is killed once the force kill delay passes", () =>
    Effect.gen(function* stubborn() {
      const stubbornCommand = {
        ...node("process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"),
        forceKillAfter: FORCE_KILL_AFTER,
      };
      const limited = mustSucceed(stubbornCommand).pipe(Effect.timeout(INTERRUPT_AFTER));
      const exit = yield* Effect.exit(limited);

      expect(Exit.isFailure(exit)).toBe(true);
    }).pipe(TestClock.withLive),
  );
});

layer(nodeServices)("command setup", (it) => {
  it.effect(
    "a command kept in the caller's process group returns without waiting for its children",
    () => returnsBeforeItsChildren,
  );

  it.effect("env adds to the parent environment instead of replacing it", () =>
    Effect.gen(function* extended() {
      const output = yield* outputOf({
        ...node("console.log(process.env.ADDED, typeof process.env.PATH)"),
        env: { ADDED: "yes" },
      });

      expect(output).toBe("yes string");
    }),
  );

  it.effect("cwd decides where the command runs", () =>
    Effect.gen(function* located() {
      const output = yield* outputOf({ ...node("console.log(process.cwd())"), cwd: "/" });

      expect(output).toBe("/");
    }),
  );

  it.effect("a command that reads stdin sees it closed, so it never waits for input", () =>
    Effect.gen(function* closed() {
      const output = yield* outputOf(
        node("process.stdin.on('end', () => console.log('closed')).resume()"),
      );

      expect(output).toBe("closed");
    }),
  );

  it.effect("the failure names the command and its arguments", () =>
    Effect.gen(function* named() {
      const error = yield* Effect.flip(outputOf(node("process.exit(4)")));

      expect(error.message).toBe("node -e process.exit(4) failed");
    }),
  );
});

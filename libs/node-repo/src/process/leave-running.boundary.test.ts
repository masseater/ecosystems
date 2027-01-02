import { pathToFileURL } from "node:url";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { ConfigProvider, Effect, FileSystem, Path, Schedule, String as Str } from "effect";
import { TestClock } from "effect/testing";

import { LOG_EXTENSION, placeOf } from "#/local-state/index.ts";

import { leaveRunning } from "./leave-running.ts";

/** @hime5 node-repo.test.process.leave-running.logs */
const LOGS = "node-repo";

/** @hime5 node-repo.test.process.leave-running.program */
const PROGRAM = `
import { writeFileSync } from "node:fs";
console.log("started");
setTimeout(() => { writeFileSync(process.argv[2], "done"); throw new Error("broken"); }, 300);
`;

const logsUnder = (
  root: string,
): (<Value, Failure, Requirements>(
  started: Effect.Effect<Value, Failure, Requirements>,
) => Effect.Effect<Value, Failure, Requirements>) =>
  Effect.provideService(
    ConfigProvider.ConfigProvider,
    ConfigProvider.fromEnv({ env: { XDG_CACHE_HOME: root } }),
  );

const logIn = Effect.fn(function* logIn(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [name = ""] = yield* fs.readDirectory(directory);
  return yield* fs.readFileString(path.join(directory, name));
});

/** @hime5 node-repo.test.process.leave-running.log-reads */
const UNTIL_BROKEN = { schedule: Schedule.spaced("50 millis"), until: Str.includes("broken") };

/** @hime5 node-repo.test.process.leave-running.short-program */
const SHORT_PROGRAM = "console.log(process.argv[2]);";

/** @hime5 node-repo.test.process.leave-running.first-read */
const UNTIL_FIRST = { schedule: Schedule.spaced("50 millis"), until: Str.includes("first") };

/** @hime5 node-repo.test.process.leave-running.second-read */
const UNTIL_SECOND = { schedule: Schedule.spaced("50 millis"), until: Str.includes("second") };

/** @hime5 node-repo.test.process.leave-running.written-program */
const shortProgram = Effect.gen(function* written() {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped();
  const entry = `${root}/short.mts`;
  yield* fs.writeFileString(entry, SHORT_PROGRAM);
  return [root, entry] as const;
});

layer(nodeServices)("leaveRunning", (it) => {
  it.effect("a second start leaves what the first one printed in the log", () =>
    Effect.gen(function* keepsLog() {
      const [root, entry] = yield* shortProgram;
      const log = logIn(`${root}/${LOGS}`);
      const program = new URL(`file://${entry}`);
      yield* leaveRunning(program, ["first"]).pipe(logsUnder(root));
      yield* log.pipe(Effect.repeat(UNTIL_FIRST), Effect.timeout("10 seconds"));
      yield* leaveRunning(program, ["second"]).pipe(logsUnder(root));
      const kept = yield* log.pipe(Effect.repeat(UNTIL_SECOND), Effect.timeout("10 seconds"));

      expect(kept).toBe("first\nsecond\n");
    }).pipe(Effect.scoped, TestClock.withLive),
  );

  it.effect("the program goes on after the caller, and what it prints is kept", () =>
    Effect.gen(function* goesOn() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      const [entry, result] = [`${root}/program.mts`, `${root}/result`];
      yield* fs.writeFileString(entry, PROGRAM);
      yield* leaveRunning(new URL(`file://${entry}`), [result]).pipe(logsUnder(root));
      const isDone = yield* fs.exists(result);
      const log = yield* logIn(`${root}/${LOGS}`).pipe(
        Effect.repeat(UNTIL_BROKEN),
        Effect.timeout("10 seconds"),
      );
      const written = yield* fs.readFileString(result);

      expect({ isDone, written }).toStrictEqual({ isDone: false, written: "done" });
      expect(log).toContain("started");
    }).pipe(Effect.scoped, TestClock.withLive),
  );
});

layer(nodeServices)("leaveRunning log name", (it) => {
  it.effect("keeps the place of the script with the log extension", () =>
    Effect.gen(function* named() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const [root, entry] = yield* shortProgram;
      const program = pathToFileURL(entry);
      yield* leaveRunning(program, ["first"]).pipe(logsUnder(root));
      const file = yield* path.fromFileUrl(program);
      const log = yield* placeOf({ owner: LOGS, name: file }, LOG_EXTENSION).pipe(logsUnder(root));
      const names = yield* fs.readDirectory(path.join(root, LOGS));

      expect(names).toStrictEqual([path.basename(log)]);
    }).pipe(Effect.scoped),
  );
});

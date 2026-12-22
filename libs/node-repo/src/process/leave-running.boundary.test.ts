import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { ConfigProvider, Effect, FileSystem, Path, Schedule, String as Str } from "effect";
import { TestClock } from "effect/testing";

import { leaveRunning } from "./leave-running.ts";

/** @hime5 node-repo.test.process.leave-running.logs */
const LOGS = "node-repo";

/** @hime5 node-repo.test.process.leave-running.program */
const PROGRAM = `
import { writeFileSync } from "node:fs";
console.log("started");
setTimeout(() => { writeFileSync(process.argv[2], "done"); throw new Error("broken"); }, 300);
`;

const logIn = Effect.fn(function* logIn(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [name = ""] = yield* fs.readDirectory(directory);
  return yield* fs.readFileString(path.join(directory, name));
});

/** @hime5 node-repo.test.process.leave-running.log-reads */
const UNTIL_BROKEN = { schedule: Schedule.spaced("50 millis"), until: Str.includes("broken") };

layer(nodeServices)("leaveRunning", (it) => {
  it.effect("the program goes on after the caller, and what it prints is kept", () =>
    Effect.gen(function* goesOn() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      const [entry, result] = [`${root}/program.mts`, `${root}/result`];
      yield* fs.writeFileString(entry, PROGRAM);
      yield* leaveRunning(new URL(`file://${entry}`), [result]).pipe(
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnv({ env: { XDG_CACHE_HOME: root } }),
        ),
      );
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

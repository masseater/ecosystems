import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { none, some } from "effect/Option";

import { ownerSwitch, sessionSwitchedOn, switchSession } from "./session-switch.ts";

const COMMANDS = ["/do-principle"];

const sessionsDirectory = Effect.fn("sessionsDirectory")(function* sessionsDirectory() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "session-switch-" });
  return path.join(root, "sessions");
});

layer(nodeServices)("session switch", (it) => {
  it("enable or any other argument turns the switch on, and disable turns it off", () => {
    expect(ownerSwitch("/do-principle enable", COMMANDS)).toStrictEqual(some(true));
    expect(ownerSwitch("/do-principle 計測の原則", COMMANDS)).toStrictEqual(some(true));
    expect(ownerSwitch("/do-principle disable", COMMANDS)).toStrictEqual(some(false));
    expect(ownerSwitch("原則を直して", COMMANDS)).toStrictEqual(none());
  });

  it.effect("a session stays on until it is switched off", () =>
    Effect.gen(function* switches() {
      const directory = yield* sessionsDirectory();
      const before = yield* sessionSwitchedOn(directory, "s1");
      yield* switchSession(directory, "s1", true);
      const on = yield* sessionSwitchedOn(directory, "s1");
      const other = yield* sessionSwitchedOn(directory, "s2");
      yield* switchSession(directory, "s1", false);
      yield* switchSession(directory, "s1", false);
      const off = yield* sessionSwitchedOn(directory, "s1");

      expect([before, on, other, off]).toStrictEqual([false, true, false, false]);
    }),
  );
});

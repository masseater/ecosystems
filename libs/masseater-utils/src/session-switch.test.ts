import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { ConfigProvider, Effect, FileSystem } from "effect";
import { none, some } from "effect/Option";

import {
  followOwnerSwitch,
  ownerSwitch,
  sessionSwitchedOn,
  switchSession,
} from "./session-switch.ts";

const COMMANDS = ["/do-principle"];
const NAME = "sessions";

const withPluginData = Effect.fn("withPluginData")(function* withPluginData() {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "session-switch-" });
  return ConfigProvider.fromUnknown({ CLAUDE_PLUGIN_DATA: root });
});

const states = Effect.fn("states")(function* states() {
  const before = yield* sessionSwitchedOn(NAME, "s1");
  yield* switchSession(NAME, "s1", true);
  const on = yield* sessionSwitchedOn(NAME, "s1");
  const other = yield* sessionSwitchedOn(NAME, "s2");
  yield* switchSession(NAME, "s1", false);
  yield* switchSession(NAME, "s1", false);
  const off = yield* sessionSwitchedOn(NAME, "s1");
  return [before, on, other, off];
});

const followed = Effect.fn("followed")(function* followed(prompts: readonly string[]) {
  yield* Effect.forEach(
    prompts,
    (prompt) => followOwnerSwitch({ prompt, session_id: "s1" }, NAME, COMMANDS),
    { concurrency: 1, discard: true },
  );
  return yield* sessionSwitchedOn(NAME, "s1");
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
      const provider = yield* withPluginData();
      const found = yield* states().pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, provider),
      );

      expect(found).toStrictEqual([false, true, false, false]);
    }),
  );

  it.effect("the prompts the owner types switch the session and other prompts leave it", () =>
    Effect.gen(function* follows() {
      const provider = yield* withPluginData();
      const opened = yield* followed(["/do-principle enable", "原則を直して"]).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, provider),
      );
      const closed = yield* followed(["/do-principle disable"]).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, provider),
      );

      expect([opened, closed]).toStrictEqual([true, false]);
    }),
  );
});

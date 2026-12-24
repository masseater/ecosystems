import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, ConfigProvider, Console, Effect, FileSystem, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { mask, setEnv, writeOutputs } from "./commands.ts";

const configOf = (values: Readonly<Record<string, string>>): ConfigProvider.ConfigProvider =>
  ConfigProvider.fromUnknown(values);

const printedBy = Effect.fn(function* printedBy(effect: Effect.Effect<void>) {
  const lines: string[] = [];
  const recording: Console.Console = {
    ...globalThis.console,
    log: (...parts: readonly string[]): void => {
      lines.push(Arr.join(parts, " "));
    },
  };
  yield* effect.pipe(Effect.provideService(Console.Console, recording));
  return lines;
});

layer(nodeServices)("workflow commands", (it) => {
  it.effect("outputs are appended to the file named by GITHUB_OUTPUT", () =>
    Effect.gen(function* appended() {
      const fs = yield* FileSystem.FileSystem;
      const path = `${yield* fs.makeTempDirectoryScoped()}/file`;
      yield* writeOutputs({ changed: "true", count: "2" }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configOf({ GITHUB_OUTPUT: path })),
      );
      yield* setEnv({ TARGET: "main" }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configOf({ GITHUB_ENV: path })),
      );
      const content = yield* fs.readFileString(path);

      expect(content).toBe("changed=true\ncount=2\nTARGET=main\n");
    }),
  );

  it.effect("a value of several lines is written with a delimiter around it", () =>
    Effect.gen(function* several() {
      const fs = yield* FileSystem.FileSystem;
      const path = `${yield* fs.makeTempDirectoryScoped()}/file`;
      yield* writeOutputs({ notes: "one\ntwo=2" }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configOf({ GITHUB_OUTPUT: path })),
      );
      const content = yield* fs.readFileString(path);
      const [head, ...rest] = Str.split("\n")(content);
      const delimiter = Str.replace("notes<<", "")(head);

      expect(delimiter).toMatch(/^end-[\da-f-]{36}$/u);
      expect(rest).toStrictEqual(["one", "two=2", delimiter, ""]);
    }),
  );

  it.effect("a masked value is printed as a workflow command", () =>
    Effect.gen(function* masked() {
      const lines = yield* printedBy(mask("secret"));

      expect(lines).toStrictEqual(["::add-mask::secret"]);
    }),
  );

  it.effect("a secret of several lines stays inside the one command that masks it", () =>
    Effect.gen(function* whole() {
      const lines = yield* printedBy(mask("first\nsecond%0A"));

      expect(lines).toStrictEqual(["::add-mask::first%0Asecond%250A"]);
    }),
  );
});

/** @hime5 node-repo.test.actions.commands.target-solutions */
const TARGET_SOLUTIONS = {
  correct: setEnv({ TARGET: "main" }),
  ownProcess: Effect.sync(() => {
    globalThis.process.env["TARGET"] = "main";
  }),
};

const handedOn = Effect.fn(function* handedOn(step: ReturnType<typeof setEnv>) {
  const fs = yield* FileSystem.FileSystem;
  const path = `${yield* fs.makeTempDirectoryScoped()}/env`;
  yield* fs.writeFileString(path, "");
  yield* step.pipe(
    Effect.provideService(ConfigProvider.ConfigProvider, configOf({ GITHUB_ENV: path })),
  );
  return yield* fs.readFileString(path);
}, Effect.scoped);

layer(nodeServices)("skill task: write-actions-steps", (it) => {
  it.effect("the correct solution hands the variable to the later steps", () =>
    Effect.gen(function* correct() {
      const environment = yield* handedOn(TARGET_SOLUTIONS.correct);

      expect(environment).toBe("TARGET=main\n");
    }),
  );

  it.effect("a variable of the own process does not reach them", () =>
    Effect.gen(function* ownProcess() {
      const environment = yield* handedOn(TARGET_SOLUTIONS.ownProcess);

      expect(environment).toBe("");
    }),
  );
});

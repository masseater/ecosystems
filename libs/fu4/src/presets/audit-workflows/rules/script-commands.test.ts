import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, ManagedRuntime, Option, Result, Schema, pipe } from "effect";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { lintText } from "#/lint-text.test.support.ts";
import RAW_CASES from "#/presets/audit-workflows/fixtures/script-cases.json" with { type: "json" };
import type { Dialect, ScriptParser } from "#/presets/audit-workflows/script.ts";
import { defineRule } from "#/rule/index.ts";
import type { RuleContext } from "#/rule/index.ts";

import { installCommands, isAdhocInstall } from "./adhoc-packages.ts";
import { environmentWrites } from "./github-env.ts";
import { isPublishCommand, publishCommands } from "./use-trusted-publishing.ts";

/** @hime5 fu4.test.script-commands.services Runtime with Node services that runs the lint which captures the script parser, disposed after the tests. */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.script-commands.parsers Script parsers captured from a lint run, so the cases can call the real parser outside a rule. */
const parsers: ScriptParser[] = [];

/** @hime5 fu4.test.script-commands.capture-rule Throwaway rule that records the script parser its context hands out. */
const capture = defineRule({
  meta: { description: "Captures the script parser" },
  check: (context: RuleContext) => {
    parsers.push(context.parseScript);
  },
});

beforeAll(() =>
  lintText({
    root: ".",
    path: "capture.yml",
    kind: "workflow",
    text: "",
    config: { plugins: { capture: { rules: { capture } } }, rules: { "capture/capture": "error" } },
  }).pipe(Effect.asVoid, services.runPromise),
);

const ScriptCases = Schema.Array(Schema.Tuple([Schema.String, Schema.Boolean]));

const ArgsCases = Schema.Array(Schema.Tuple([Schema.Array(Schema.String), Schema.Boolean]));

const Cases = Schema.Struct({
  BASH_WRITES: ScriptCases,
  CMD_WRITES: Schema.Array(Schema.String),
  PWSH_WRITES: ScriptCases,
  PUBLISH_COMMANDS: ArgsCases,
  PWSH_PUBLISHES: ScriptCases,
  INSTALL_COMMANDS: ArgsCases,
  PWSH_INSTALLS: ScriptCases,
});

const {
  BASH_WRITES,
  CMD_WRITES,
  PWSH_WRITES,
  PUBLISH_COMMANDS,
  PWSH_PUBLISHES,
  INSTALL_COMMANDS,
  PWSH_INSTALLS,
} = Result.getOrThrow(Schema.decodeUnknownResult(Cases)(RAW_CASES));

const parser = (): ScriptParser => Option.getOrThrow(Arr.head(parsers));

const writes =
  (dialect: Dialect) =>
  (script: string): boolean =>
    Arr.isReadonlyArrayNonEmpty(environmentWrites(parser())(dialect, script));

const expectedSpans = (line: string, expected: boolean): readonly string[] => {
  if (expected) {
    return [line];
  }
  return [];
};

describe("github-env", () => {
  test.each(BASH_WRITES)("bash %j", (script, expected) => {
    expect(writes("bash")(script)).toBe(expected);
  });

  test.each(CMD_WRITES)("cmd %j", (script) => {
    expect(writes("cmd")(script)).toBe(true);
  });

  test.each(PWSH_WRITES)("pwsh %j", (script, expected) => {
    expect(writes("pwsh")(script)).toBe(expected);
  });
});

const wrapped = (line: string): string => `Write-Host '🦀'\n${line}\nWrite-Host done`;

const spans = (commands: readonly { readonly text: string }[]): readonly string[] =>
  pipe(
    commands,
    Arr.map((command) => command.text),
  );

const pwshSpans =
  (find: typeof publishCommands) =>
  (line: string): readonly string[] =>
    spans(find(parser())("pwsh", wrapped(line)));

describe("use-trusted-publishing", () => {
  test.each(PUBLISH_COMMANDS)("%j", ([name = "", ...args], expected) => {
    expect(isPublishCommand(name)(args)).toBe(expected);
  });

  test.each(PWSH_PUBLISHES)("pwsh %j", (line, expected) => {
    expect(pwshSpans(publishCommands)(line)).toStrictEqual(expectedSpans(line, expected));
  });
});

describe("adhoc-packages", () => {
  test.each(INSTALL_COMMANDS)("%j", ([name = "", ...args], expected) => {
    expect(isAdhocInstall(name)(args)).toBe(expected);
  });

  test.each(PWSH_INSTALLS)("pwsh %j", (line, expected) => {
    expect(pwshSpans(installCommands)(line)).toStrictEqual(expectedSpans(line, expected));
  });
});

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, ManagedRuntime, Option, Path, pipe } from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { Fu4Config, InputKind } from "#/config/index.ts";
import { native, sourceView } from "#/native/index.ts";
import { projectOf, scriptParser } from "#/project.ts";
import { activeRules, flattenConfig } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf, sourceOf } from "#/source/index.ts";

import { zizmor } from "./presets.ts";

/** @hime5 fu4.test.zizmor-columns.lint-text-input */
interface LintTextInput {
  readonly root: string;
  readonly path: string;
  readonly text: string;
  readonly kind?: InputKind;
  readonly config?: Fu4Config;
}

const kindFor = (input: LintTextInput): InputKind =>
  pipe(
    Option.fromNullishOr(input.kind),
    Option.orElse(() => kindOf(input.path)),
    Option.getOrElse((): InputKind => "workflow"),
  );

const lintText = Effect.fn("fu4.lintText")(function* lintText(input: LintTextInput) {
  const config = flattenConfig(input.config ?? {});
  const addon = yield* native;
  const source = sourceOf(sourceView(addon.parseText(input.text)));
  const results = yield* runFile({
    path: input.path,
    kind: kindFor(input),
    source,
    rules: activeRules(config)(input.path),
    settings: config.settings ?? {},
    project: projectOf(input.root, addon),
    parseScript: scriptParser(addon),
  });
  return ordered(results);
});

/** @hime5 fu4.test.zizmor-columns.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.zizmor-columns.input */
const INPUT = "template-injection/issue-988-repro.yml";

/** @hime5 fu4.test.zizmor-columns.expected */
const EXPECTED = ["19:29", "30:57"];

test("reports zizmor findings at character columns, as zizmor prints them", () =>
  Effect.gen(function* columns() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(import.meta.url));
    const root = path.join(path.dirname(file), "audit-workflows/fixtures/inputs");
    const text = yield* fileSystem.readFileString(path.join(root, INPUT));
    const found = yield* lintText({
      root,
      path: INPUT,
      kind: "workflow",
      text,
      config: zizmor({ persona: "pedantic", online: false }),
    });
    const places = pipe(
      found,
      Arr.filter((each) => each.rule === "zizmor/template-injection"),
      Arr.map((each) => `${String(each.line)}:${String(each.column)}`),
    );

    expect(places).toStrictEqual(EXPECTED);
  }).pipe(services.runPromise));

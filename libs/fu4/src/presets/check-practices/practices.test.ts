import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, ManagedRuntime, Option, pipe } from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { Fu4Config, InputKind } from "#/config/index.ts";
import { native, sourceView } from "#/native/index.ts";
import { projectOf, scriptParser } from "#/project.ts";
import { activeRules, flattenConfig } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf, sourceOf } from "#/source/index.ts";

import { practicesPlugin } from "./index.ts";

/** @hime5 fu4.test.practices.lint-text-input */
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

/** @hime5 fu4.test.practices.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

const workflow = (head: string, checkout = ""): string =>
  `name: ci\n${head}jobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n${checkout}`;

const reported = Effect.fn("reported")(function* reported(text: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectory({ prefix: "fu4-practices-" });
  const found = yield* lintText({
    root,
    path: ".github/workflows/ci.yml",
    text,
    config: {
      plugins: { practices: practicesPlugin },
      rules: {
        "practices/workflow-cancel": "error",
        "practices/full-history-checkout": "error",
        "practices/default-value": "error",
      },
    },
  });
  return pipe(
    found,
    Arr.map(({ rule, line }) => `${rule}:${String(line)}`),
  );
});

test("reports cancel-in-progress on a workflow that a push starts", () =>
  Effect.gen(function* cancelOnPush() {
    const found = yield* reported(
      workflow("on: push\nconcurrency:\n  group: ci\n  cancel-in-progress: true\n"),
    );

    expect(found).toStrictEqual(["practices/workflow-cancel:5"]);
  }).pipe(services.runPromise));

test("lets a job cancel, and a workflow that is not started by a push", () =>
  Effect.gen(function* jobAndPullRequest() {
    const onJob = yield* reported(
      "name: ci\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    concurrency:\n      group: ci\n      cancel-in-progress: true\n    steps:\n      - run: echo ok\n",
    );
    const onPullRequest = yield* reported(
      workflow("on: pull_request\nconcurrency:\n  group: ci\n  cancel-in-progress: true\n"),
    );

    expect([onJob, onPullRequest]).toStrictEqual([[], []]);
  }).pipe(services.runPromise));

test("reports a checkout that fetches the whole history", () =>
  Effect.gen(function* wholeHistory() {
    const found = yield* reported(
      workflow("on: push\n", "        with:\n          fetch-depth: 0\n"),
    );

    expect(found).toStrictEqual(["practices/full-history-checkout:9"]);
  }).pipe(services.runPromise));

test("lets a checkout fetch a shallow history", () =>
  Effect.gen(function* shallowHistory() {
    const found = yield* reported(
      workflow("on: push\n", "        with:\n          fetch-depth: 1\n"),
    );

    expect(found).toStrictEqual([]);
  }).pipe(services.runPromise));

test("reports settings that repeat the defaults of GitHub Actions", () =>
  Effect.gen(function* defaults() {
    const found = yield* reported(
      "name: ci\non: workflow_dispatch\nconcurrency:\n  group: ci\n  cancel-in-progress: false\njobs:\n  test:\n    runs-on: ubuntu-latest\n    timeout-minutes: 360\n    concurrency:\n      group: test\n      cancel-in-progress: false\n    strategy:\n      fail-fast: true\n      matrix:\n        os: [a, b]\n    steps:\n      - run: echo ok\n",
    );

    expect(found).toStrictEqual([
      "practices/default-value:5",
      "practices/default-value:7",
      "practices/default-value:12",
      "practices/default-value:14",
    ]);
  }).pipe(services.runPromise));

test("lets settings that differ from the defaults or come from an expression", () =>
  Effect.gen(function* notDefaults() {
    const found = yield* reported(
      `name: ci\non: workflow_dispatch\nconcurrency:\n  group: ci\n  cancel-in-progress: \${{ github.ref != 'refs/heads/main' }}\njobs:\n  test:\n    runs-on: ubuntu-latest\n    timeout-minutes: 30\n    concurrency:\n      group: test\n      cancel-in-progress: true\n    strategy:\n      fail-fast: false\n      matrix:\n        os: [a, b]\n    steps:\n      - run: echo ok\n`,
    );

    expect(found).toStrictEqual([]);
  }).pipe(services.runPromise));

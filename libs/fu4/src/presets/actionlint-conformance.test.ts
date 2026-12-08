import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { Diagnostic } from "#/config/index.ts";
import { lintText } from "#/lint-text.test.support.ts";
import { actionlint } from "#/presets/presets.ts";

import {
  FIXTURES,
  KNOWN,
  PREFIX,
  expectedOf,
  normalize,
  verdictOf,
} from "./actionlint-harness.test.support.ts";
import type { Outcome } from "./actionlint-harness.test.support.ts";

/** @hime5 fu4.test.actionlint-conformance.services Node runtime the conformance test runs on, disposed after the tests. */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.actionlint-conformance.skipped Fixture name fragment for actionlint cases the preset does not reproduce, left out of the comparison. */
const SKIPPED = "pyflakes";

/** @hime5 fu4.test.actionlint-conformance.workflow Matches workflow fixture files and strips their extension to get the case stem. */
const WORKFLOW = /\.ya?ml$/u;

/** @hime5 fu4.test.actionlint-conformance.groups Fixture folders of actionlint's test suite that are compared. */
const GROUPS = ["err", "examples", "ok"];

/** @hime5 fu4.test.actionlint-conformance.passing Fixture folder whose workflows should produce no findings. */
const PASSING = "ok";

/** @hime5 fu4.test.actionlint-conformance.shellcheck Rule and fixture name fragment for shellcheck findings, kept only where the case is about shellcheck. */
const SHELLCHECK = "shellcheck";

/** @hime5 fu4.test.actionlint-conformance.sequential Runs fixtures one at a time so lint runs do not overlap. */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.actionlint-conformance.here Folder of the test file, from which the fixtures and known-differences file are found. */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

const readIn = Effect.fn("readIn")(function* readIn(dir: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fileSystem.readFileString(path.join(dir, name));
});

const shown = (diagnostic: Diagnostic): string =>
  `test.yaml:${diagnostic.line}:${diagnostic.column}: ${normalize(diagnostic.message)} [${Str.replace(PREFIX, "")(diagnostic.rule)}]`;

const isWorkflow = (name: string): boolean => WORKFLOW.test(name) && !Str.includes(SKIPPED)(name);

const expectedIn = Effect.fn("expectedIn")(function* expectedIn(
  dir: string,
  group: string,
  stem: string,
) {
  if (group === PASSING) {
    return [];
  }
  const text = yield* readIn(dir, `${stem}.out`);
  return expectedOf(text);
});

const compare = Effect.fn("compare")(function* compare(dir: string, group: string, name: string) {
  const stem = Str.replace(WORKFLOW, "")(name);
  const text = yield* readIn(dir, name);
  const found = yield* lintText({
    root: dir,
    path: "test.yaml",
    kind: "workflow",
    text,
    config: actionlint(),
  });
  const want = yield* expectedIn(dir, group, stem);
  const shellchecked = group === PASSING || Str.includes(SHELLCHECK)(stem);
  const have = pipe(
    found,
    Arr.filter((diagnostic) => shellchecked || diagnostic.rule !== `${PREFIX}${SHELLCHECK}`),
    Arr.map(shown),
  );
  return { id: `${group}/${stem}`, want, have } satisfies Outcome;
});

const groupOutcomes = Effect.fn("groupOutcomes")(function* groupOutcomes(
  root: string,
  group: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = path.join(root, group);
  const entries = yield* fileSystem.readDirectory(dir);
  const names = Arr.sort(pipe(entries, Arr.filter(isWorkflow)), Str.Order);
  return yield* Effect.forEach(names, (name) => compare(dir, group, name), SEQUENTIAL);
});

test("matches actionlint on its workflow fixtures", () =>
  Effect.gen(function* conformance() {
    const path = yield* Path.Path;
    const dir = yield* here;
    const root = path.join(dir, FIXTURES);
    const groups = yield* Effect.forEach(GROUPS, (group) => groupOutcomes(root, group), SEQUENTIAL);
    const known = yield* readIn(dir, KNOWN);
    const verdict = verdictOf(known)(Arr.flatten(groups));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

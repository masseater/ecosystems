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

import { INPUT_KIND } from "#/config/index.ts";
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

/**
 * Node runtime the conformance test runs on, disposed after the tests.
 * @hime5 fu4.test.actionlint-conformance.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/**
 * Fixture name fragment for actionlint cases the preset does not reproduce, left out of the
 * comparison.
 * @hime5 fu4.test.actionlint-conformance.skipped
 */
const SKIPPED = "pyflakes";

/**
 * Matches workflow fixture files and strips their extension to get the case stem.
 * @hime5 fu4.test.actionlint-conformance.workflow
 */
const WORKFLOW = /\.ya?ml$/u;

/**
 * Fixture folders of actionlint's test suite that are compared.
 * @hime5 fu4.test.actionlint-conformance.groups
 */
const GROUPS = ["err", "examples", "ok"];

/**
 * Fixture folder whose workflows should produce no findings.
 * @hime5 fu4.test.actionlint-conformance.passing
 */
const PASSING = "ok";

/**
 * Rule and fixture name fragment for shellcheck findings, kept only where the case is about
 * shellcheck.
 * @hime5 fu4.test.actionlint-conformance.shellcheck
 */
const SHELLCHECK = "shellcheck";

/**
 * Runs fixtures one at a time so lint runs do not overlap.
 * @hime5 fu4.test.actionlint-conformance.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/**
 * Folder of the test file, from which the fixtures and known-differences file are found.
 * @hime5 fu4.test.actionlint-conformance.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** Reads a file from a fixture folder as text. */
const readIn = Effect.fn("readIn")(function* readIn(dir: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fileSystem.readFileString(path.join(dir, name));
});

/**
 * Formats a finding the way actionlint prints it, so it can be compared with the expected output.
 */
const shown = (diagnostic: Diagnostic): string =>
  `test.yaml:${diagnostic.line}:${diagnostic.column}: ${normalize(diagnostic.message)} [${Str.replace(PREFIX, "")(diagnostic.rule)}]`;

/** Tells whether a fixture is a workflow to compare and not a skipped case. */
const isWorkflow = (name: string): boolean => WORKFLOW.test(name) && !Str.includes(SKIPPED)(name);

/** Reads the expected actionlint output of a case, nothing for passing cases. */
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

/** Lints one fixture with the preset and pairs its findings with actionlint's expected ones. */
const compare = Effect.fn("compare")(function* compare(dir: string, group: string, name: string) {
  const stem = Str.replace(WORKFLOW, "")(name);
  const text = yield* readIn(dir, name);
  const found = yield* lintText({
    root: dir,
    path: "test.yaml",
    kind: INPUT_KIND.workflow,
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

/** Compares every workflow fixture of one group in name order. */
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

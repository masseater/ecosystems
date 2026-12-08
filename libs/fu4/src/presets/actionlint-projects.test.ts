import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { INPUT_KIND } from "#/config/index.ts";
import type { Diagnostic } from "#/config/index.ts";
import { lintText } from "#/lint-text.test.support.ts";

import {
  FIXTURES,
  KNOWN,
  PREFIX,
  expectedOf,
  normalize,
  verdictOf,
} from "./actionlint-harness.test.support.ts";
import type { Outcome } from "./actionlint-harness.test.support.ts";
import { projectConfigOf } from "./actionlint-projects.test.support.ts";
import type { ProjectConfig } from "./actionlint-projects.test.support.ts";

/**
 * Node runtime the project fixture comparison runs on, disposed after the test.
 * @hime5 fu4.test.actionlint-projects.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/**
 * Extension of a workflow file inside a project fixture.
 * @hime5 fu4.test.actionlint-projects.workflow-pattern
 */
const WORKFLOW = /\.ya?ml$/u;

/**
 * Fixture entries that are expected outputs or notes rather than project directories.
 * @hime5 fu4.test.actionlint-projects.not-project-pattern
 */
const NOT_PROJECT = /\.(?:out|md)$/u;

/**
 * File name of actionlint's own configuration inside a project fixture.
 * @hime5 fu4.test.actionlint-projects.config-file
 */
const CONFIG = "actionlint.yaml";

/**
 * Runs fixtures one at a time so the results keep a stable order.
 * @hime5 fu4.test.actionlint-projects.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/**
 * Directory of the test file, from which the fixtures are found.
 * @hime5 fu4.test.actionlint-projects.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** Reads a text file from a directory. */
const readIn = Effect.fn("readIn")(function* readIn(dir: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fileSystem.readFileString(path.join(dir, name));
});

/**
 * Formats a finding the way actionlint prints it, with the fixture root rewritten and the rule
 * prefix dropped.
 */
const shown =
  (file: string, root: string) =>
  (diagnostic: Diagnostic): string => {
    const message = Str.replaceAll(root, "testdata/projects")(normalize(diagnostic.message));
    return `${file}:${diagnostic.line}:${diagnostic.column}: ${message} [${Str.replace(PREFIX, "")(diagnostic.rule)}]`;
  };

/** Lints one workflow of a project fixture and drops the findings the project's config ignores. */
const lintFile = Effect.fn("lintFile")(function* lintFile(
  dir: string,
  project: ProjectConfig,
  file: string,
) {
  const path = yield* Path.Path;
  const text = yield* readIn(dir, file);
  const found = yield* lintText({
    root: dir,
    path: file,
    kind: INPUT_KIND.workflow,
    text,
    config: project.config,
  });
  const root = path.dirname(dir);
  return pipe(
    found,
    Arr.filter((diagnostic) => !project.ignored(file, diagnostic.message)),
    Arr.map(shown(file, root)),
  );
});

/** Reads the project fixture's actionlint configuration, or the default when it has none. */
const configIn = Effect.fn("configIn")(function* configIn(dir: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(dir, CONFIG);
  const exists = yield* fileSystem.exists(file);
  if (!exists) {
    return projectConfigOf(Option.none());
  }
  const text = yield* fileSystem.readFileString(file);
  return projectConfigOf(Option.some(text));
});

/** Lists the workflow files of a project fixture in sorted order. */
const workflowsIn = Effect.fn("workflowsIn")(function* workflowsIn(dir: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fileSystem.readDirectory(path.join(dir, "workflows"), { recursive: true });
  const sorted = Arr.sort(
    pipe(
      entries,
      Arr.filter((entry) => WORKFLOW.test(entry)),
    ),
    Str.Order,
  );
  return pipe(
    sorted,
    Arr.map((entry) => `workflows/${entry}`),
  );
});

/** Pairs the findings for every workflow in a project fixture with actionlint's expected output. */
const compare = Effect.fn("compare")(function* compare(root: string, name: string) {
  const path = yield* Path.Path;
  const dir = path.join(root, name);
  const project = yield* configIn(dir);
  const files = yield* workflowsIn(dir);
  const have = yield* Effect.forEach(files, (file) => lintFile(dir, project, file), SEQUENTIAL);
  const expected = yield* readIn(root, `${name}.out`);
  return {
    id: `projects/${name}`,
    want: expectedOf(expected),
    have: Arr.flatten(have),
  } satisfies Outcome;
});

test("matches actionlint on its project fixtures", () =>
  Effect.gen(function* projects() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const root = path.join(dir, FIXTURES, "projects");
    const entries = yield* fileSystem.readDirectory(root);
    const names = Arr.sort(
      pipe(
        entries,
        Arr.filter((entry) => !NOT_PROJECT.test(entry)),
      ),
      Str.Order,
    );
    const outcomes = yield* Effect.forEach(names, (name) => compare(root, name), SEQUENTIAL);
    const known = yield* readIn(dir, KNOWN);

    expect(verdictOf(known)(outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

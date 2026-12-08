import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { INPUT_KIND } from "#/config/index.ts";
import type { Diagnostic } from "#/config/index.ts";
import { lintText } from "#/lint-text.test.support.ts";
import { actionlint } from "#/presets/presets.ts";

import { FIXTURES, PREFIX, normalize, verdictOf } from "./actionlint-harness.test.support.ts";
import type { Outcome } from "./actionlint-harness.test.support.ts";

/**
 * Recorded workflows and expected findings taken from actionlint's Go tests outside testdata.
 * @hime5 fu4.test.actionlint-lint-calls.calls-fixture
 */
const CALLS = `${FIXTURES}/lint-calls.json`;

/**
 * List of recorded cases expected to differ from actionlint, so only new differences or fixes fail
 * the test.
 * @hime5 fu4.test.actionlint-lint-calls.known-failures
 */
const KNOWN = "fixtures/actionlint-lint-calls-known-failures.txt";

/**
 * Lints the recorded workflows one at a time.
 * @hime5 fu4.test.actionlint-lint-calls.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/** Shape of one finding actionlint reported for a recorded workflow. */
const ErrorSchema = Schema.Struct({
  line: Schema.Int,
  column: Schema.Int,
  message: Schema.String,
  rule: Schema.String,
});

/**
 * Shape of one recorded actionlint call: the workflow, its config variables, why it cannot run
 * here, and the expected findings.
 */
const CallSchema = Schema.Struct({
  id: Schema.String,
  content: Schema.String,
  configVariables: Schema.String.pipe(Schema.Array, Schema.NullOr),
  unsupported: Schema.String,
  errors: Schema.Array(ErrorSchema),
});

/** One recorded actionlint call decoded from the fixture. */
type Call = typeof CallSchema.Type;

/** Decodes the JSON fixture of recorded calls. */
const Recorded = CallSchema.pipe(Schema.Array, Schema.fromJsonString);

/**
 * Directory of the test file, against which the fixtures are resolved.
 * @hime5 fu4.test.actionlint-lint-calls.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** Formats a fu4 finding the way actionlint prints it, so the two can be compared. */
const shown = (diagnostic: Diagnostic): string =>
  `${String(diagnostic.line)}:${String(diagnostic.column)}: ${normalize(diagnostic.message)} [${Str.replace(PREFIX, "")(diagnostic.rule)}]`;

/** Formats the findings actionlint expects for a recorded call. */
const wantOf = (call: Call): readonly string[] =>
  pipe(
    call.errors,
    Arr.map(
      ({ line, column, message, rule }) =>
        `${String(line)}:${String(column)}: ${message} [${rule}]`,
    ),
  );

/**
 * Lints one recorded workflow and pairs the expected findings with the actual ones, or marks it as
 * not run when unsupported.
 */
const outcomeOf = Effect.fn("outcomeOf")(function* outcomeOf(dir: string, call: Call) {
  if (Str.isNonEmpty(call.unsupported)) {
    return {
      id: call.id,
      want: wantOf(call),
      have: [`not run: ${call.unsupported}`],
    } satisfies Outcome;
  }
  const found = yield* lintText({
    root: dir,
    path: "test.yaml",
    kind: INPUT_KIND.workflow,
    text: call.content,
    config: actionlint(),
  });
  return { id: call.id, want: wantOf(call), have: pipe(found, Arr.map(shown)) } satisfies Outcome;
});

/**
 * Node runtime that the test runs its effects on and disposes afterward.
 * @hime5 fu4.test.actionlint-lint-calls.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches actionlint on the workflows its Go tests lint outside testdata", () =>
  Effect.gen(function* lintCalls() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, CALLS));
    const calls = yield* Schema.decodeEffect(Recorded)(text);
    const outcomes = yield* Effect.forEach(calls, (call) => outcomeOf(dir, call), SEQUENTIAL);
    const known = yield* fileSystem.readFileString(path.join(dir, KNOWN));

    expect(verdictOf(known)(outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

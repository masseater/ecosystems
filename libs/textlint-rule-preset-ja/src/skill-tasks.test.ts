import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import type { TextlintMessage } from "@textlint/types";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { Scope } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { createLinter, loadTextlintrc } from "textlint";
import { describe, expect, it } from "vite-plus/test";

import {
  CONFIGURE_PRESET_SOLUTIONS,
  CONFIGURE_PRESET_TASK,
  KUROMOJIN_EXPECTED,
  KUROMOJIN_HOOK_SOLUTIONS,
  KUROMOJIN_HOOK_TASK,
  KUROMOJIN_RULE,
  KUROMOJIN_SAMPLE,
  REWRITE_FLAGGED_DRAFT,
  REWRITE_FLAGGED_SOLUTIONS,
  REWRITE_FLAGGED_TASK,
  WHOLE_PRESET,
} from "./skill-tasks.test.fixture.ts";

const taggedError = Schema.TaggedError;

class GradeError extends taggedError<GradeError, { readonly brand: unique symbol }>()(
  "GradeError",
  { message: Schema.String },
) {}

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.services */
type Services = ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.files */
type Files = FileSystem.FileSystem | Path.Path;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.timeout */
const TIMEOUT = 60_000;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.passed */
const PASSED = "passed";

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.package-name */
const PACKAGE = "@r_masseater/textlint-rule-preset-ja";

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.package-root */
const PACKAGE_ROOT = new URL("..", import.meta.url);

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.preset-entry */
const PRESET_ENTRY = new URL("./index.ts", import.meta.url).href;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.shim-manifest */
const SHIM_MANIFEST = `{ "name": "${PACKAGE}", "type": "module", "main": "index.mjs" }`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.shim-entry */
const SHIM_ENTRY = `export { default } from "${PRESET_ENTRY}";\n`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.document */
const DOCUMENT = "ボトルネック、人のやり取り。\n\n詳細は README.md にある。\n";

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kept-rule */
const KEPT_RULE = "@r_masseater/ja/no-taigendome";

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kept-words */
const KEPT_WORDS = ["ボトルネック", "人のやり取り", "互換性", "[setup.md](setup.md)"];

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.quotation-marks */
const QUOTATION_MARKS = ["「", "『", "\n>"];

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.finding */
type Finding = Readonly<{ ruleId: string; line: number }>;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.runtime */
const runtime = ManagedRuntime.make(nodeServices);

const failed = (message: string): GradeError => GradeError.make({ message });

const failedWith =
  (message: string) =>
  (cause: unknown): GradeError =>
    failed(`${message}: ${String(cause)}`);

const readCandidate = (path: string): Effect.Effect<string, GradeError, FileSystem.FileSystem> =>
  Effect.gen(function* read() {
    const fileSystem = yield* FileSystem.FileSystem;
    return yield* fileSystem.readFileString(path);
  }).pipe(Effect.mapError(failedWith(`could not read ${path}`)));

const gradeCandidate = (
  variable: string,
  grade: (text: string) => Effect.Effect<void, GradeError, Services>,
): Effect.Effect<void, GradeError, Services> =>
  Config.option(Config.String(variable)).pipe(
    Effect.orElseSucceed(() => Option.none<string>()),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (path) => Effect.flatMap(readCandidate(path), grade),
      }),
    ),
  );

const outcomeOf = (
  graded: Effect.Effect<void, GradeError, Services>,
): Effect.Effect<string, never, Services> =>
  graded.pipe(
    Effect.as(PASSED),
    Effect.catchTag("GradeError", ({ message }) => Effect.succeed(message)),
  );

const asserted =
  (assert: (outcome: string) => void) =>
  (outcome: string): string => {
    assert(outcome);
    return outcome;
  };

const expectOutcome = (
  graded: Effect.Effect<void, GradeError, Services>,
  expected: string,
): Promise<string> =>
  outcomeOf(graded).pipe(
    Effect.map(
      asserted((outcome) => {
        expect(outcome).toBe(expected);
      }),
    ),
    runtime.runPromise,
  );

const expectFailureContaining = (
  graded: Effect.Effect<void, GradeError, Services>,
  expected: string,
): Promise<string> =>
  outcomeOf(graded).pipe(
    Effect.map(
      asserted((outcome) => {
        expect(outcome).toContain(expected);
      }),
    ),
    runtime.runPromise,
  );

const writeFile = (file: string, text: string): Effect.Effect<void, GradeError, Files> =>
  Effect.gen(function* write() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
    yield* fileSystem.writeFileString(file, text);
  }).pipe(Effect.mapError(failedWith(`could not write ${file}`)));

const temporary = (
  prefix: string,
): Effect.Effect<string, GradeError, FileSystem.FileSystem | Scope.Scope> =>
  Effect.gen(function* makeFolder() {
    const fileSystem = yield* FileSystem.FileSystem;
    return yield* fileSystem.makeTempDirectoryScoped({ prefix });
  }).pipe(Effect.mapError(failedWith("could not make a folder")));

const installedPreset = (root: string): Effect.Effect<string, GradeError, Files> =>
  Effect.gen(function* install() {
    const path = yield* Path.Path;
    const modules = path.join(root, "node_modules");
    const installed = path.join(modules, PACKAGE);
    yield* writeFile(path.join(installed, "package.json"), SHIM_MANIFEST);
    yield* writeFile(path.join(installed, "index.mjs"), SHIM_ENTRY);
    return modules;
  });

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.lint-input */
type LintInput = Readonly<{
  configFilePath: string;
  node_modulesDir: string;
  file: string;
  text: string;
}>;

const lintedWith = ({
  configFilePath,
  node_modulesDir,
  file,
  text,
}: LintInput): Effect.Effect<readonly TextlintMessage[], GradeError> =>
  Effect.gen(function* lint() {
    const descriptor = yield* Effect.tryPromise({
      try: () => loadTextlintrc({ configFilePath, node_modulesDir }),
      catch: failedWith("textlint could not load the config"),
    });
    const result = yield* Effect.tryPromise({
      try: () => createLinter({ descriptor }).lintText(text, file),
      catch: failedWith("textlint failed"),
    });
    return result.messages;
  });

const findingsUnder = (
  configText: string,
  text: string,
): Effect.Effect<readonly Finding[], GradeError, Files> =>
  Effect.gen(function* lintWithConfig() {
    const path = yield* Path.Path;
    const root = yield* temporary("preset-ja-config-");
    const modules = yield* installedPreset(root);
    const configFilePath = path.join(root, ".textlintrc.json");
    yield* writeFile(configFilePath, configText);
    const messages = yield* lintedWith({
      configFilePath,
      node_modulesDir: modules,
      file: path.join(root, "note.md"),
      text,
    });
    return pipe(
      messages,
      Arr.map(({ ruleId, loc }): Finding => ({ ruleId, line: loc.start.line })),
    );
  }).pipe(Effect.scoped);

const listed = (findings: readonly Finding[]): string =>
  pipe(
    findings,
    Arr.map(({ ruleId, line }) => `${String(line)} ${ruleId}`),
    Arr.join(", "),
  );

const gradeConfig = (configText: string): Effect.Effect<void, GradeError, Files> =>
  findingsUnder(configText, DOCUMENT).pipe(
    Effect.map(Arr.map(({ ruleId }) => ruleId)),
    Effect.filterOrFail(
      (ids) => Arr.join(ids, ", ") === KEPT_RULE,
      (ids) => failed(`expected only ${KEPT_RULE}, got [${Arr.join(ids, ", ")}]`),
    ),
    Effect.asVoid,
  );

const missing = (words: readonly string[], text: string): readonly string[] =>
  pipe(
    words,
    Arr.filter((word) => !Str.includes(word)(text)),
  );

const present = (marks: readonly string[], text: string): readonly string[] =>
  pipe(
    marks,
    Arr.filter((mark) => Str.includes(mark)(text)),
  );

const gradeRewrite = (text: string): Effect.Effect<void, GradeError, Files> =>
  Effect.succeed(text).pipe(
    Effect.filterOrFail(
      (note) => Arr.isReadonlyArrayEmpty(missing(KEPT_WORDS, note)),
      (note) => failed(`the note lost ${Arr.join(missing(KEPT_WORDS, note), ", ")}`),
    ),
    Effect.filterOrFail(
      (note) => Arr.isReadonlyArrayEmpty(present(QUOTATION_MARKS, note)),
      (note) =>
        failed(`the note hides sentences in ${Arr.join(present(QUOTATION_MARKS, note), " ")}`),
    ),
    Effect.flatMap((note) => findingsUnder(WHOLE_PRESET, note)),
    Effect.filterOrFail(Arr.isReadonlyArrayEmpty, (findings) =>
      failed(`the preset still reports ${listed(findings)}`),
    ),
    Effect.asVoid,
  );

const linkedPackage = (project: string): Effect.Effect<void, GradeError, Files> =>
  Effect.gen(function* link() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const installed = path.join(project, "node_modules", PACKAGE);
    yield* fileSystem.makeDirectory(path.dirname(installed), { recursive: true });
    const target = yield* path.fromFileUrl(PACKAGE_ROOT);
    yield* fileSystem.symlink(target, installed);
  }).pipe(Effect.mapError(failedWith("could not link the package")));

const ruleRun = (hook: string, rule: string, cwd: string): ChildProcess.Command =>
  ChildProcess.make("node", ["--import", hook, rule, KUROMOJIN_SAMPLE], { cwd });

const hookOutput = (hookSource: string): Effect.Effect<string, GradeError, Services> =>
  Effect.gen(function* runRule() {
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const root = yield* temporary("preset-ja-hook-");
    const project = path.join(root, "project");
    const hook = path.join(project, "kuromojin-on-lindera.mjs");
    const rule = path.join(root, "store", "kuromojin-rule", "index.cjs");
    yield* linkedPackage(project);
    yield* writeFile(hook, hookSource);
    yield* writeFile(rule, KUROMOJIN_RULE);
    return yield* spawner
      .string(ruleRun(hook, rule, project), { includeStderr: true })
      .pipe(Effect.mapError(failedWith("node did not run")));
  }).pipe(Effect.scoped);

const gradeHook = (hookSource: string): Effect.Effect<void, GradeError, Services> =>
  hookOutput(hookSource).pipe(
    Effect.filterOrFail(
      (output) => output === KUROMOJIN_EXPECTED,
      (output) => failed(`the rule printed ${output} instead of ${KUROMOJIN_EXPECTED}`),
    ),
    Effect.asVoid,
  );

describe("skill task: configure-japanese-preset", () => {
  it("states the task", () => {
    expect(CONFIGURE_PRESET_TASK).toContain(".textlintrc.json");
  });

  it(
    "accepts the rule switched off inside the preset options",
    () => expectOutcome(gradeConfig(CONFIGURE_PRESET_SOLUTIONS.correct), PASSED),
    TIMEOUT,
  );

  it(
    "grades the config in CONFIGURE_PRESET_CANDIDATE",
    () => expectOutcome(gradeCandidate("CONFIGURE_PRESET_CANDIDATE", gradeConfig), PASSED),
    TIMEOUT,
  );

  it(
    "rejects the rule switched off with a top-level key",
    () =>
      expectOutcome(
        gradeConfig(CONFIGURE_PRESET_SOLUTIONS.topLevelRuleKey),
        `expected only ${KEPT_RULE}, got [${KEPT_RULE}, @r_masseater/ja/no-ni-aru-file]`,
      ),
    TIMEOUT,
  );

  it(
    "rejects a preset name without the scope, which textlint drops silently",
    () =>
      expectOutcome(
        gradeConfig(CONFIGURE_PRESET_SOLUTIONS.unscopedName),
        `expected only ${KEPT_RULE}, got []`,
      ),
    TIMEOUT,
  );
});

describe("skill task: rewrite-flagged-japanese", () => {
  it("states the task", () => {
    expect(REWRITE_FLAGGED_TASK).toContain("reports nothing");
  });

  it(
    "the draft is reported by both rules",
    () =>
      expectOutcome(
        gradeRewrite(REWRITE_FLAGGED_DRAFT),
        "the preset still reports 3 @r_masseater/ja/no-taigendome, 5 @r_masseater/ja/no-taigendome, 7 @r_masseater/ja/no-ni-aru-file",
      ),
    TIMEOUT,
  );

  it(
    "accepts sentences rewritten with a predicate and a verb for the file",
    () => expectOutcome(gradeRewrite(REWRITE_FLAGGED_SOLUTIONS.correct), PASSED),
    TIMEOUT,
  );

  it(
    "grades the note in REWRITE_FLAGGED_CANDIDATE",
    () => expectOutcome(gradeCandidate("REWRITE_FLAGGED_CANDIDATE", gradeRewrite), PASSED),
    TIMEOUT,
  );

  it(
    "rejects the polite form, which keeps both patterns",
    () =>
      expectOutcome(
        gradeRewrite(REWRITE_FLAGGED_SOLUTIONS.politeForm),
        "the preset still reports 5 @r_masseater/ja/no-taigendome, 7 @r_masseater/ja/no-ni-aru-file",
      ),
    TIMEOUT,
  );

  it(
    "rejects sentences hidden in quotations",
    () =>
      expectOutcome(
        gradeRewrite(REWRITE_FLAGGED_SOLUTIONS.quoted),
        "the note hides sentences in 「 \n>",
      ),
    TIMEOUT,
  );
});

describe("skill task: run-kuromojin-rules-on-lindera", () => {
  it("states the task", () => {
    expect(KUROMOJIN_HOOK_TASK).toContain("node --import");
  });

  it(
    "accepts a hook that answers with the URL resolved from the hook's own file",
    () => expectOutcome(gradeHook(KUROMOJIN_HOOK_SOLUTIONS.correct), PASSED),
    TIMEOUT,
  );

  it(
    "grades the hook module in KUROMOJIN_HOOK_CANDIDATE",
    () => expectOutcome(gradeCandidate("KUROMOJIN_HOOK_CANDIDATE", gradeHook), PASSED),
    TIMEOUT,
  );

  it(
    "rejects a hook that passes its own parentURL to nextResolve, which require() ignores",
    () =>
      expectFailureContaining(
        gradeHook(KUROMOJIN_HOOK_SOLUTIONS.parentOverride),
        "Cannot find module '@r_masseater/textlint-rule-preset-ja/kuromojin'",
      ),
    TIMEOUT,
  );

  it(
    "rejects a hook that points kuromojin at the preset entry",
    () =>
      expectFailureContaining(
        gradeHook(KUROMOJIN_HOOK_SOLUTIONS.presetEntry),
        "tokenize is not a function",
      ),
    TIMEOUT,
  );
});

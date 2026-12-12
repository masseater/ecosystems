import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { SCRIPT_LANGUAGE } from "#/config/index.ts";
import type { Fu4Config, InputKind } from "#/config/index.ts";
import { native, sourceView } from "#/native/index.ts";
import { projectOf, scriptParser } from "#/project.ts";
import { activeRules, defineRule, flattenConfig } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf, sourceOf } from "#/source/index.ts";

import { CODES, checkShell, messageOf, parseableScript } from "./index.ts";
import type { Finding } from "./index.ts";

/** @hime5 fu4.test.shell.lint-text-input */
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

/** @hime5 fu4.test.shell.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.shell.corpus */
const CORPUS = "fixtures/shellcheck";

/** @hime5 fu4.test.shell.upstream */
const UPSTREAM = "fixtures/shellcheck-upstream";

/** @hime5 fu4.test.shell.script-extension */
const SCRIPT = ".in";

/** @hime5 fu4.test.shell.minimum-scripts */
const MINIMUM_SCRIPTS = 300;

/** @hime5 fu4.test.shell.minimum-upstream */
const MINIMUM_UPSTREAM = 100;

/** @hime5 fu4.test.shell.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.shell.implemented */
const IMPLEMENTED = new Set(
  pipe(
    Rec.values(CODES),
    Arr.map((code) => `SC${String(code.number)}`),
  ),
);

const rendered = (finding: Finding): string => {
  const code = CODES[finding.code];
  return `SC${String(code.number)}:${code.level}:${String(finding.line)}:${String(finding.column)}: ${messageOf(finding)}`;
};

const scriptIn = (settings: Readonly<Record<string, unknown>>): string =>
  pipe(
    Rec.get(settings, "script"),
    Option.filter(Str.isString),
    Option.getOrElse(() => ""),
  );

/** @hime5 fu4.test.shell.probe */
const probe = defineRule({
  meta: { description: "Runs the shell checker on the script in the settings" },
  check: (context) => {
    const parsed = context.parseScript(
      SCRIPT_LANGUAGE.bash,
      parseableScript(scriptIn(context.settings)),
    );
    for (const finding of checkShell(parsed)) {
      context.report({ line: 1, column: 1, message: rendered(finding) });
    }
  },
});

const configOf = (script: string): Fu4Config => ({
  plugins: { probe: { rules: { probe } } },
  rules: { "probe/probe": "error" },
  settings: { script },
});

const sortedLines = (lines: readonly string[]): readonly string[] => Arr.sort(lines, Str.Order);

const isImplemented = (line: string): boolean =>
  pipe(
    Arr.head(Str.split(":")(line)),
    Option.exists((code) => IMPLEMENTED.has(code)),
  );

const recorded = (text: string): readonly string[] =>
  sortedLines(pipe(Str.split("\n")(text), Arr.filter(isImplemented)));

/** @hime5 fu4.test.shell.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

const compare = Effect.fn("compare")(function* compare(dir: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const script = yield* fileSystem.readFileString(path.join(dir, name));
  const out = `${path.basename(name, SCRIPT)}.out`;
  const expected = yield* fileSystem.readFileString(path.join(dir, out));
  const found = yield* lintText({
    root: dir,
    path: "test.yaml",
    kind: "workflow",
    text: "",
    config: configOf(script),
  });
  const have = pipe(
    found,
    Arr.map((diagnostic) => diagnostic.message),
  );
  return { name, want: recorded(expected), have: sortedLines(have) };
});

const differs = (outcome: {
  readonly want: readonly string[];
  readonly have: readonly string[];
}): boolean => !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

const corpusOutcomes = Effect.fn("corpusOutcomes")(function* corpusOutcomes(directory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const base = yield* here;
  const dir = path.join(base, directory);
  const entries = yield* fileSystem.readDirectory(dir);
  const isScript = Str.endsWith(".in");
  const scripts = sortedLines(pipe(entries, Arr.filter(isScript)));
  const outcomes = yield* Effect.forEach(scripts, (name) => compare(dir, name), SEQUENTIAL);
  return { scripts: scripts.length, differing: pipe(outcomes, Arr.filter(differs)) };
});

test("matches shellcheck on its recorded corpus", () =>
  Effect.gen(function* recordedCorpus() {
    const { scripts, differing } = yield* corpusOutcomes(CORPUS);

    expect(scripts).toBeGreaterThan(MINIMUM_SCRIPTS);
    expect(differing).toStrictEqual([]);
  }).pipe(services.runPromise));

test("matches shellcheck on the scripts of its own unit tests", () =>
  Effect.gen(function* upstream() {
    const { scripts, differing } = yield* corpusOutcomes(UPSTREAM);

    expect(scripts).toBeGreaterThan(MINIMUM_UPSTREAM);
    expect(differing).toStrictEqual([]);
  }).pipe(services.runPromise));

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
import type { Fu4Config } from "#/config/index.ts";
import { lintText } from "#/lint-text.test.support.ts";
import { defineRule } from "#/rule/index.ts";

import { CODES, checkShell, messageOf, parseableScript } from "./index.ts";
import type { Finding } from "./index.ts";

/** @hime5 fu4.test.shell.services Runtime with Node services that the corpus tests run in, disposed after them. */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.shell.corpus Directory of shellcheck's recorded scripts and outputs. */
const CORPUS = "fixtures/shellcheck";

/** @hime5 fu4.test.shell.upstream Directory of scripts taken from shellcheck's own unit tests. */
const UPSTREAM = "fixtures/shellcheck-upstream";

/** @hime5 fu4.test.shell.script-extension Matches the input extension of a corpus script, replaced to find its recorded output. */
const SCRIPT = /\.in$/u;

/** @hime5 fu4.test.shell.minimum-scripts Fewest recorded scripts the corpus must hold, so a lost fixture directory cannot pass. */
const MINIMUM_SCRIPTS = 300;

/** @hime5 fu4.test.shell.minimum-upstream Fewest upstream unit test scripts the corpus must hold. */
const MINIMUM_UPSTREAM = 100;

/** @hime5 fu4.test.shell.sequential Runs the corpus comparisons one at a time. */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.shell.implemented Shellcheck codes the checker implements, so recorded findings of other codes are ignored. */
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

/** @hime5 fu4.test.shell.probe Rule that runs the shell checker on the script from settings and reports each finding. */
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

/** @hime5 fu4.test.shell.here Directory of the test file, where the corpus directories sit. */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

const compare = Effect.fn("compare")(function* compare(dir: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const script = yield* fileSystem.readFileString(path.join(dir, name));
  const out = Str.replace(SCRIPT, ".out")(name);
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

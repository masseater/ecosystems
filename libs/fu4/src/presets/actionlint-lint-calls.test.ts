import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { Diagnostic, Fu4Config, InputKind } from "#/config/index.ts";
import { native, sourceView } from "#/native/index.ts";
import { projectOf, scriptParser } from "#/project.ts";
import { activeRules, flattenConfig } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf, sourceOf } from "#/source/index.ts";

import { actionlint } from "./presets.ts";

/** @hime5 fu4.test.actionlint-lint-calls.lint-text-input */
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

/** @hime5 fu4.test.actionlint-lint-calls.backslash */
const BACKSLASH = "\\";

/** @hime5 fu4.test.actionlint-lint-calls.slash */
const SLASH = "/";

/** @hime5 fu4.test.actionlint-lint-calls.next */
const NEXT = 1;

/** @hime5 fu4.test.actionlint-lint-calls.digit */
const DIGIT = /\d/u;

/** @hime5 fu4.test.actionlint-lint-calls.repeat-end */
const REPEAT_END = /[\d,]/u;

/** @hime5 fu4.test.actionlint-lint-calls.flags */
const FLAGS = ["u", ""];

const isRepetition = (char: string, previous: string, next: string): boolean =>
  (char === "{" && DIGIT.test(next)) || (char === "}" && REPEAT_END.test(previous));

const escapeAt =
  (chars: readonly string[]) =>
  (char: string, index: number): string => {
    const previous = pipe(
      Arr.get(chars, index - NEXT),
      Option.getOrElse(() => ""),
    );
    const next = pipe(
      Arr.get(chars, index + NEXT),
      Option.getOrElse(() => ""),
    );
    const brace = char === "{" || char === "}";
    if (brace && previous !== BACKSLASH && !isRepetition(char, previous, next)) {
      return `${BACKSLASH}${char}`;
    }
    return char;
  };

const goLiteralBraces = (source: string): string => {
  const chars = Str.split("")(source);
  return pipe(chars, Arr.map(escapeAt(chars)), Arr.join(""));
};

const attempt =
  (source: string) =>
  (flags: string): Option.Option<RegExp> => {
    try {
      return Option.some(new RegExp(source, flags));
    } catch {
      return Option.none();
    }
  };

const compile = (source: string): Option.Option<RegExp> =>
  pipe(
    [source, goLiteralBraces(source)],
    Arr.flatMap((candidate) => pipe(FLAGS, Arr.map(attempt(candidate)))),
    Arr.getSomes,
    Arr.head,
  );

const isPattern = (want: string): boolean =>
  want.length > NEXT && Str.startsWith(SLASH)(want) && Str.endsWith(SLASH)(want);

const matches =
  (have: string) =>
  (want: string): boolean => {
    if (isPattern(want)) {
      return pipe(
        compile(Str.slice(NEXT, -NEXT)(want)),
        Option.exists((pattern) => pattern.test(have)),
      );
    }
    return want === have;
  };

const sameLines =
  (have: readonly string[]) =>
  (want: readonly string[]): boolean =>
    want.length === have.length &&
    pipe(
      Arr.zip(want, have),
      Arr.every(([expected, actual]) => matches(actual)(expected)),
    );

/** @hime5 fu4.test.actionlint-lint-calls.comment */
const COMMENT = " #";

/** @hime5 fu4.test.actionlint-lint-calls.fields */
const FIELDS = " ";

/** @hime5 fu4.test.actionlint-lint-calls.fixtures */
const FIXTURES = "fixtures/actionlint";

/** @hime5 fu4.test.actionlint-lint-calls.prefix */
const PREFIX = "actionlint/";

/** @hime5 fu4.test.actionlint-lint-calls.ported */
const PORTED = pipe(
  Rec.get(actionlint().plugins ?? {}, "actionlint"),
  Option.map((plugin) => Rec.keys(plugin.rules)),
  Option.getOrElse((): readonly string[] => []),
);

/** @hime5 fu4.test.actionlint-lint-calls.known-type */
interface Known {
  readonly id: string;
  readonly kind: string;
}

/** @hime5 fu4.test.actionlint-lint-calls.outcome */
interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

const knownOf = (line: string): readonly Known[] => {
  const [entry] = Str.split(COMMENT)(line);
  const [id, kind = ""] = Str.split(FIELDS)(Str.trim(entry));
  if (Str.isEmpty(id)) {
    return [];
  }
  return [{ id, kind }];
};

const lines = (text: string): readonly string[] => Str.split("\n")(text);

const differs = (outcome: Outcome): boolean => !sameLines(outcome.have)(outcome.want);

const report = (outcome: Outcome): string =>
  Arr.join([outcome.id, "  want", ...outcome.want, "  have", ...outcome.have], "\n");

const unexpectedOf = (failing: readonly Outcome[], listed: readonly Known[]): readonly string[] => {
  const ids = pipe(
    listed,
    Arr.map((entry) => entry.id),
  );
  return pipe(
    failing,
    Arr.filter((outcome) => !Arr.contains(ids, outcome.id)),
    Arr.map(report),
  );
};

const fixedOf =
  (failing: readonly Outcome[], checked: readonly Outcome[]) =>
  (listed: readonly Known[]): readonly string[] => {
    const failed = pipe(
      failing,
      Arr.map((outcome) => outcome.id),
    );
    const ids = pipe(
      checked,
      Arr.map((outcome) => outcome.id),
    );
    return pipe(
      listed,
      Arr.filter(
        (entry) =>
          Arr.contains(PORTED, entry.kind) &&
          Arr.contains(ids, entry.id) &&
          !Arr.contains(failed, entry.id),
      ),
      Arr.map((entry) => entry.id),
    );
  };

const verdictOf =
  (known: string) =>
  (
    outcomes: readonly Outcome[],
  ): { readonly unexpected: readonly string[]; readonly fixed: readonly string[] } => {
    const listed = pipe(lines(known), Arr.flatMap(knownOf));
    const failing = pipe(outcomes, Arr.filter(differs));
    return {
      unexpected: unexpectedOf(failing, listed),
      fixed: fixedOf(failing, outcomes)(listed),
    };
  };

/** @hime5 fu4.test.actionlint-lint-calls.config-name */
const CONFIG_NAME = "the fu4 section of vite.config.ts";

const normalize = (message: string): string =>
  pipe(
    message,
    Str.replaceAll(`variables in ${CONFIG_NAME} are`, "variables in actionlint.yaml are"),
    Str.replaceAll(`is empty in ${CONFIG_NAME}.`, "is empty in actionlint.yaml."),
    Str.replaceAll(CONFIG_NAME, "actionlint.yaml config file"),
  );

/** @hime5 fu4.test.actionlint-lint-calls.calls-fixture */
const CALLS = `${FIXTURES}/lint-calls.json`;

/** @hime5 fu4.test.actionlint-lint-calls.known-failures */
const KNOWN = "fixtures/actionlint-lint-calls-known-failures.txt";

/** @hime5 fu4.test.actionlint-lint-calls.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.actionlint-lint-calls.error-schema */
const ErrorSchema = Schema.Struct({
  line: Schema.Int,
  column: Schema.Int,
  message: Schema.String,
  rule: Schema.String,
});

/** @hime5 fu4.test.actionlint-lint-calls.call-schema */
const CallSchema = Schema.Struct({
  id: Schema.String,
  content: Schema.String,
  configVariables: Schema.String.pipe(Schema.Array, Schema.NullOr),
  unsupported: Schema.String,
  errors: Schema.Array(ErrorSchema),
});

type Call = typeof CallSchema.Type;

/** @hime5 fu4.test.actionlint-lint-calls.recorded */
const Recorded = CallSchema.pipe(Schema.Array, Schema.fromJsonString);

/** @hime5 fu4.test.actionlint-lint-calls.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

const shown = (diagnostic: Diagnostic): string =>
  `${String(diagnostic.line)}:${String(diagnostic.column)}: ${normalize(diagnostic.message)} [${Str.replace(PREFIX, "")(diagnostic.rule)}]`;

const wantOf = (call: Call): readonly string[] =>
  pipe(
    call.errors,
    Arr.map(
      ({ line, column, message, rule }) =>
        `${String(line)}:${String(column)}: ${message} [${rule}]`,
    ),
  );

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
    kind: "workflow",
    text: call.content,
    config: actionlint(),
  });
  return { id: call.id, want: wantOf(call), have: pipe(found, Arr.map(shown)) } satisfies Outcome;
});

/** @hime5 fu4.test.actionlint-lint-calls.services */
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

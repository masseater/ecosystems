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

import type { Diagnostic, Fu4Config, InputKind } from "#/config/index.ts";
import { native, sourceView } from "#/native/index.ts";
import { projectOf, scriptParser } from "#/project.ts";
import { activeRules, flattenConfig } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf as inputKindOf, sourceOf } from "#/source/index.ts";

import { actionlint } from "./presets.ts";

/** @hime5 fu4.test.actionlint-conformance.lint-text-input */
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
    Option.orElse(() => inputKindOf(input.path)),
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

/** @hime5 fu4.test.actionlint-conformance.backslash */
const BACKSLASH = "\\";

/** @hime5 fu4.test.actionlint-conformance.closing-regex */
const CLOSING_REGEX = `${BACKSLASH}]/`;

/** @hime5 fu4.test.actionlint-conformance.slash */
const SLASH = "/";

/** @hime5 fu4.test.actionlint-conformance.start */
const START = 0;

/** @hime5 fu4.test.actionlint-conformance.next */
const NEXT = 1;

/** @hime5 fu4.test.actionlint-conformance.digit */
const DIGIT = /\d/u;

/** @hime5 fu4.test.actionlint-conformance.repeat-end */
const REPEAT_END = /[\d,]/u;

/** @hime5 fu4.test.actionlint-conformance.trailing-backslashes */
const TRAILING_BACKSLASHES = /\\+$/u;

/** @hime5 fu4.test.actionlint-conformance.flags */
const FLAGS = ["u", ""];

const labelled = (line: string): string => {
  if (Str.includes(' label "')(line)) {
    return "runner-label";
  }
  return "expression";
};

const bracketed = (body: string): Option.Option<string> =>
  pipe(
    Str.lastIndexOf("[")(body),
    Option.map((open) => Str.replace(TRAILING_BACKSLASHES, "")(Str.slice(open + NEXT)(body))),
    Option.filter(Str.isNonEmpty),
  );

const kindOf = (line: string): Option.Option<string> => {
  if (Str.endsWith(CLOSING_REGEX)(line)) {
    return bracketed(Str.slice(START, -CLOSING_REGEX.length)(line));
  }
  if (Str.startsWith(SLASH)(line)) {
    return Option.some(labelled(line));
  }
  if (Str.endsWith("]")(line)) {
    return bracketed(Str.slice(START, -NEXT)(line));
  }
  return Option.none();
};

const stripOpenParen = (kind: string): string => {
  if (Str.startsWith("(")(kind)) {
    return Str.slice(NEXT)(kind);
  }
  return kind;
};

const stripParens = (kind: string): string => {
  const withoutOpen = stripOpenParen(kind);
  if (Str.endsWith(")")(withoutOpen)) {
    return Str.slice(START, -NEXT)(withoutOpen);
  }
  return withoutOpen;
};

const isPorted =
  (ported: readonly string[]) =>
  (kind: string): boolean =>
    pipe(
      stripParens(kind),
      Str.split("|"),
      Arr.some((each) => Arr.contains(ported, each)),
    );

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

/** @hime5 fu4.test.actionlint-conformance.comment */
const COMMENT = " #";

/** @hime5 fu4.test.actionlint-conformance.fields */
const FIELDS = " ";

/** @hime5 fu4.test.actionlint-conformance.fixtures */
const FIXTURES = "fixtures/actionlint";

/** @hime5 fu4.test.actionlint-conformance.prefix */
const PREFIX = "actionlint/";

/** @hime5 fu4.test.actionlint-conformance.ported */
const PORTED = pipe(
  Rec.get(actionlint().plugins ?? {}, "actionlint"),
  Option.map((plugin) => Rec.keys(plugin.rules)),
  Option.getOrElse((): readonly string[] => []),
);

/** @hime5 fu4.test.actionlint-conformance.known-type */
interface Known {
  readonly id: string;
  readonly kind: string;
}

/** @hime5 fu4.test.actionlint-conformance.outcome */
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

const expectedOf = (text: string): readonly string[] =>
  pipe(
    lines(text),
    Arr.filter((line) => Option.exists(kindOf(line), isPorted(PORTED))),
  );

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

/** @hime5 fu4.test.actionlint-conformance.known */
const KNOWN = "fixtures/actionlint-known-failures.txt";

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

/** @hime5 fu4.test.actionlint-conformance.config-name */
const CONFIG_NAME = "the fu4 section of vite.config.ts";

const normalize = (message: string): string =>
  pipe(
    message,
    Str.replaceAll(`variables in ${CONFIG_NAME} are`, "variables in actionlint.yaml are"),
    Str.replaceAll(`is empty in ${CONFIG_NAME}.`, "is empty in actionlint.yaml."),
    Str.replaceAll(CONFIG_NAME, "actionlint.yaml config file"),
  );

/** @hime5 fu4.test.actionlint-conformance.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.actionlint-conformance.skipped */
const SKIPPED = "pyflakes";

/** @hime5 fu4.test.actionlint-conformance.groups */
const GROUPS = ["err", "examples", "ok"];

/** @hime5 fu4.test.actionlint-conformance.passing */
const PASSING = "ok";

/** @hime5 fu4.test.actionlint-conformance.shellcheck */
const SHELLCHECK = "shellcheck";

/** @hime5 fu4.test.actionlint-conformance.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.actionlint-conformance.here */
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

const isWorkflow = (name: string): boolean =>
  (Str.endsWith(".yml")(name) || Str.endsWith(".yaml")(name)) && !Str.includes(SKIPPED)(name);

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
  const path = yield* Path.Path;
  const stem = path.basename(name, path.extname(name));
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

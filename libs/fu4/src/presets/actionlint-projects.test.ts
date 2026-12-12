import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { minimatch } from "minimatch";
import { afterAll, expect, test } from "vite-plus/test";
import { parse } from "yaml";

import { lintText } from "#/index.ts";
import type { Diagnostic, Fu4Config } from "#/index.ts";

import { actionlint } from "./presets.ts";

/** @hime5 fu4.test.actionlint-projects.backslash */
const BACKSLASH = "\\";

/** @hime5 fu4.test.actionlint-projects.closing-regex */
const CLOSING_REGEX = `${BACKSLASH}]/`;

/** @hime5 fu4.test.actionlint-projects.slash */
const SLASH = "/";

/** @hime5 fu4.test.actionlint-projects.start */
const START = 0;

/** @hime5 fu4.test.actionlint-projects.next */
const NEXT = 1;

/** @hime5 fu4.test.actionlint-projects.digit */
const DIGIT = /\d/u;

/** @hime5 fu4.test.actionlint-projects.repeat-end */
const REPEAT_END = /[\d,]/u;

/** @hime5 fu4.test.actionlint-projects.trailing-backslashes */
const TRAILING_BACKSLASHES = /\\+$/u;

/** @hime5 fu4.test.actionlint-projects.flags */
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

/** @hime5 fu4.test.actionlint-projects.comment */
const COMMENT = " #";

/** @hime5 fu4.test.actionlint-projects.fields */
const FIELDS = " ";

/** @hime5 fu4.test.actionlint-projects.fixtures */
const FIXTURES = "fixtures/actionlint";

/** @hime5 fu4.test.actionlint-projects.prefix */
const PREFIX = "actionlint/";

/** @hime5 fu4.test.actionlint-projects.ported */
const PORTED = pipe(
  Rec.get(actionlint().plugins ?? {}, "actionlint"),
  Option.map((plugin) => Rec.keys(plugin.rules)),
  Option.getOrElse((): readonly string[] => []),
);

/** @hime5 fu4.test.actionlint-projects.known-type */
interface Known {
  readonly id: string;
  readonly kind: string;
}

/** @hime5 fu4.test.actionlint-projects.outcome */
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

/** @hime5 fu4.test.actionlint-projects.known */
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

/** @hime5 fu4.test.actionlint-projects.config-name */
const CONFIG_NAME = "the fu4 section of vite.config.ts";

const normalize = (message: string): string =>
  pipe(
    message,
    Str.replaceAll(`variables in ${CONFIG_NAME} are`, "variables in actionlint.yaml are"),
    Str.replaceAll(`is empty in ${CONFIG_NAME}.`, "is empty in actionlint.yaml."),
    Str.replaceAll(CONFIG_NAME, "actionlint.yaml config file"),
  );

/** @hime5 fu4.test.actionlint-projects.project-config */
interface ProjectConfig {
  readonly config: Fu4Config;
  readonly ignored: (file: string, message: string) => boolean;
}

const recordOf = (value: unknown): Readonly<Record<string, unknown>> => {
  if (Predicate.isObject(value) && !Arr.isArray(value)) {
    return value;
  }
  return {};
};

const ignoreOf = (rule: unknown): readonly string[] => {
  const { ignore } = recordOf(rule);
  if (!Arr.isArray(ignore)) {
    return [];
  }
  return pipe(ignore, Arr.filter(Predicate.isString));
};

const patternsFor =
  (paths: Readonly<Record<string, unknown>>) =>
  (file: string): readonly RegExp[] =>
    pipe(
      Rec.toEntries(paths),
      Arr.filter(([glob]) => minimatch(file, glob)),
      Arr.flatMap(([, rule]) => ignoreOf(rule)),
      Arr.map((source) => new RegExp(source, "u")),
    );

const projectConfigOf = (text: Option.Option<string>): ProjectConfig => {
  const raw = pipe(
    text,
    Option.map((found): unknown => parse(found)),
    Option.getOrUndefined,
    recordOf,
  );
  const { paths, ...settings } = raw;
  const patterns = patternsFor(recordOf(paths));
  return {
    config: { ...actionlint(), settings: { actionlint: settings } },
    ignored: (file, message) =>
      pipe(
        patterns(file),
        Arr.some((pattern) => pattern.test(message)),
      ),
  };
};

/** @hime5 fu4.test.actionlint-projects.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.actionlint-projects.not-project-pattern */
const NOT_PROJECT_EXTENSIONS = [".out", ".md"] as const;

/** @hime5 fu4.test.actionlint-projects.config-file */
const CONFIG = "actionlint.yaml";

/** @hime5 fu4.test.actionlint-projects.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.actionlint-projects.here */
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

const shown =
  (file: string, root: string) =>
  (diagnostic: Diagnostic): string => {
    const message = Str.replaceAll(root, "testdata/projects")(normalize(diagnostic.message));
    return `${file}:${diagnostic.line}:${diagnostic.column}: ${message} [${Str.replace(PREFIX, "")(diagnostic.rule)}]`;
  };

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
    kind: "workflow",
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

const workflowsIn = Effect.fn("workflowsIn")(function* workflowsIn(dir: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fileSystem.readDirectory(path.join(dir, "workflows"), { recursive: true });
  const sorted = Arr.sort(
    pipe(
      entries,
      Arr.filter((entry) => Str.endsWith(".yml")(entry) || Str.endsWith(".yaml")(entry)),
    ),
    Str.Order,
  );
  return pipe(
    sorted,
    Arr.map((entry) => `workflows/${entry}`),
  );
});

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
        Arr.filter(
          (entry) =>
            !pipe(
              NOT_PROJECT_EXTENSIONS,
              Arr.some((ext) => Str.endsWith(ext)(entry)),
            ),
        ),
      ),
      Str.Order,
    );
    const outcomes = yield* Effect.forEach(names, (name) => compare(root, name), SEQUENTIAL);
    const known = yield* readIn(dir, KNOWN);

    expect(verdictOf(known)(outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

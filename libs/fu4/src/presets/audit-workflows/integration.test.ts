import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";
import { parse } from "yaml";

import { defineRule, lintText } from "#/index.ts";
import type { Fu4Config, InputKind, RuleContext } from "#/index.ts";
import { characterColumnOf } from "#/presets/text/index.ts";

import { AUDITS } from "./concerns/index.ts";
import { inputOf } from "./input.ts";
import { findingsOf } from "./run.ts";
import { settingsOf } from "./settings.ts";

/** @hime5 fu4.test.integration.node-runtime */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.integration.inputs-directory */
const INPUTS = "fixtures/inputs";

/** @hime5 fu4.test.integration.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.integration.minimum-cases */
const MINIMUM_CASES = 280;

/** @hime5 fu4.test.integration.one-based */
const ONE_BASED = 1;

/** @hime5 fu4.test.integration.start-index */
const START = 0;

type Audit = (typeof AUDITS)[number];
type AuditInput = Option.Option.Value<ReturnType<ReturnType<ReturnType<typeof inputOf>>>>;
type ZizmorSettings = Result.Result.Success<ReturnType<ReturnType<typeof settingsOf>>>;
type Finding = Effect.Success<ReturnType<ReturnType<typeof findingsOf>>>[number];

const groupOf =
  (name: string) =>
  (match: RegExpMatchArray | null): Option.Option<string> =>
    pipe(
      Option.fromNullishOr(match),
      Option.flatMap((found) => Option.fromNullishOr(found.groups)),
      Option.flatMap((groups) => Option.fromNullishOr(groups[name])),
    );

const pathBase = (path: string): string =>
  Option.match(Str.lastIndexOf("/")(path), {
    onNone: () => path,
    onSome: (index) => Str.slice(index + ONE_BASED)(path),
  });

const pathParent = (path: string): string =>
  Option.match(Str.lastIndexOf("/")(path), {
    onNone: () => "",
    onSome: (index) => Str.slice(START, index)(path),
  });

const kindOf = (path: string): InputKind => {
  const base = pathBase(path);
  if (Str.endsWith(".github/workflows")(pathParent(path))) {
    return "workflow";
  }
  if (base === "action.yml" || base === "action.yaml") {
    return "action";
  }
  if (base === "dependabot.yml" || base === "dependabot.yaml") {
    return "dependabot";
  }
  if (Str.startsWith(".pre-commit-")(base)) {
    return "pre-commit";
  }
  return "workflow";
};

const isAuditable = (path: string): boolean => {
  const base = pathBase(path);
  return (
    Str.endsWith(".github/workflows")(pathParent(path)) ||
    base === "action.yml" ||
    base === "action.yaml" ||
    base === ".pre-commit-config.yaml" ||
    ((base === "dependabot.yml" || base === "dependabot.yaml") &&
      Str.endsWith(".github")(pathParent(path)))
  );
};

/** @hime5 fu4.test.integration.expected-finding */
const ExpectedFinding = Schema.Struct({
  ident: Schema.String,
  line: Schema.Finite,
  column: Schema.Finite,
  annotation: Schema.String,
  severity: Schema.String,
  confidence: Schema.String,
  persona: Schema.String,
});

type Expected = typeof ExpectedFinding.Type;

/** @hime5 fu4.test.integration.probe-message */
const ProbeMessage = Schema.fromJsonString(
  Schema.Struct({
    audit: Schema.String,
    index: Schema.Finite,
    offset: Schema.Finite,
    finding: ExpectedFinding,
  }),
);

/** @hime5 fu4.test.integration.first */
const FIRST = 1;

const primaryLocation = (found: Finding): Finding["locations"][number] =>
  Option.getOrThrow(Arr.findFirst(found.locations, (each) => each.symbolic.kind === "primary"));

const titled = (word: string): string => Str.capitalize(word);

const rendered = (found: Finding): Expected => {
  const location = primaryLocation(found);
  return {
    ident: found.ident,
    line: location.concrete.start.row + ONE_BASED,
    column: location.concrete.start.column + ONE_BASED,
    annotation: location.symbolic.annotation,
    severity: titled(found.severity),
    confidence: titled(found.confidence),
    persona: titled(found.persona),
  };
};

const encodeMessage = (message: typeof ProbeMessage.Type): string =>
  Result.getOrThrow(Schema.encodeResult(ProbeMessage)(message));

/** @hime5 fu4.test.integration.known-audits */
const KNOWN_AUDITS = pipe(
  AUDITS,
  Arr.map((audit) => audit.ident),
);

const probedOf = (message: string): typeof ProbeMessage.Type =>
  Result.getOrThrow(Schema.decodeResult(ProbeMessage)(message));

const reportedBy =
  (context: RuleContext, audit: Audit) =>
  (findings: readonly Finding[]): void => {
    for (const [index, found] of findings.entries()) {
      const message = encodeMessage({
        audit: audit.ident,
        index,
        offset: primaryLocation(found).concrete.startOffset,
        finding: rendered(found),
      });
      context.report({ line: FIRST, column: FIRST, message });
    }
  };

const reportAll =
  (context: RuleContext, settings: ZizmorSettings, input: AuditInput) =>
  (audit: Audit): Effect.Effect<void> =>
    findingsOf(audit)({
      input,
      settings,
      project: context.project,
      parseScript: context.parseScript,
      github: Option.none(),
    }).pipe(Effect.map(reportedBy(context, audit)));

/** @hime5 fu4.test.integration.probe */
const probe = defineRule({
  meta: {
    description: "Runs every ported zizmor audit",
    kinds: ["workflow", "action", "dependabot", "pre-commit"],
  },
  check: (context: RuleContext) => {
    const settings = settingsOf(KNOWN_AUDITS)(context.settings);
    if (Result.isFailure(settings)) {
      return Effect.void;
    }
    const inputs = Option.toArray(inputOf(context.kind)(context.filename)(context.source));
    return Effect.forEach(
      inputs,
      (input) => Effect.forEach(AUDITS, reportAll(context, settings.success, input), SEQUENTIAL),
      SEQUENTIAL,
    );
  },
});

/** @hime5 fu4.test.integration.zizmor-audit-dir */
const ZIZMOR_TESTS = "fixtures/zizmor-tests/audit";

/** @hime5 fu4.test.integration.known-failures-file */
const KNOWN = "fixtures/zizmor-tests-known-failures.txt";

/** @hime5 fu4.test.integration.rust-function-pattern */
const FUNCTION = /\nfn (?<name>\w+)\(\)/gu;

/** @hime5 fu4.test.integration.snapshot-assert-marker */
const ASSERT = "insta::assert_snapshot!(";

/** @hime5 fu4.test.integration.snapshot-literal-pattern */
const SNAPSHOT = /@(?<raw>r#*)?"/u;

/** @hime5 fu4.test.integration.input-pattern */
const INPUT = /\.input\(\s*input_under_test\(\s*"(?<path>[^"]+)"/gu;

/** @hime5 fu4.test.integration.config-pattern */
const CONFIG = /\.config\(\s*input_under_test\(\s*"(?<path>[^"]+)"/u;

/** @hime5 fu4.test.integration.args-pattern */
const ARGS = /\.args\(\[(?<list>[^\]]*)\]\)/gu;

/** @hime5 fu4.test.integration.quoted-pattern */
const QUOTED = /"(?<text>[^"]*)"/gu;

/** @hime5 fu4.test.integration.finding-header-pattern */
const HEADER = /^\s*(?<level>error|warning|help|info)\[(?<ident>[\w-]+)\]:/u;

/** @hime5 fu4.test.integration.finding-location-pattern */
const ARROW = /^\s*-->\s+(?<path>\S+):(?<line>\d+):(?<column>\d+)\s*$/u;

/** @hime5 fu4.test.integration.input-placeholder */
const INPUT_MARK = "@@INPUT@@";

/** @hime5 fu4.test.integration.slash */
const SLASH = "/";

/** @hime5 fu4.test.integration.escape-pattern */
const ESCAPE = /\\(?<char>.)/gsu;

/** @hime5 fu4.test.integration.raw-prefix-length */
const PREFIX = 1;

/** @hime5 fu4.test.integration.next-step */
const NEXT = 1;

/** @hime5 fu4.test.integration.severity-levels */
const LEVELS: ReadonlyMap<string, string> = new Map([
  ["error", "High"],
  ["warning", "Medium"],
  ["help", "Low"],
  ["info", "Informational"],
]);

/** @hime5 fu4.test.integration.invocation */
interface Invocation {
  readonly inputs: readonly string[];
  readonly config: Option.Option<string>;
  readonly args: readonly string[];
  readonly unsupported: readonly string[];
}

/** @hime5 fu4.test.integration.snapshot-case */
interface SnapshotCase {
  readonly id: string;
  readonly invocation: Invocation;
  readonly expected: readonly string[];
}

const groupsOf = (pattern: RegExp, text: string, group: string): readonly string[] =>
  pipe(
    Arr.fromIterable(Str.matchAll(pattern)(text)),
    Arr.flatMap((match) => Option.toArray(groupOf(group)(match))),
  );

const firstGroup = (pattern: RegExp, text: string, group: string): Option.Option<string> =>
  groupOf(group)(pattern.exec(text));

/** @hime5 fu4.test.integration.unsupported-features */
const UNSUPPORTED: readonly (readonly [string, string])[] = [
  [".diff(", "fix"],
  ["workspace.path()", "workspace"],
  ["NetworkMode::AssertOnline", "online"],
  ["OutputMode::", "output"],
  ["expects_failure(", "failure"],
  [".stdin(", "stdin"],
];

const unsupportedIn = (chain: string): readonly string[] =>
  pipe(
    UNSUPPORTED,
    Arr.filter(([needle]) => Str.includes(needle)(chain)),
    Arr.map(([, reason]) => reason),
  );

const invocationOf = (chain: string): Invocation => ({
  inputs: groupsOf(INPUT, chain, "path"),
  config: firstGroup(CONFIG, chain, "path"),
  args: pipe(
    groupsOf(ARGS, chain, "list"),
    Arr.flatMap((list) => groupsOf(QUOTED, list, "text")),
  ),
  unsupported: unsupportedIn(chain),
});

const quotedEnd = (text: string, start: number): number => {
  let at = start;
  while (at < text.length && text[at] !== '"') {
    at += Number(text[at] === "\\") + NEXT;
  }
  return at;
};

/** @hime5 fu4.test.integration.literal */
interface Literal {
  readonly chain: string;
  readonly body: string;
}

const rawBody = (chunk: string, start: number, hashes: string): string =>
  Option.match(Str.indexOf(`"${hashes}`)(Str.slice(start)(chunk)), {
    onNone: () => Str.slice(start)(chunk),
    onSome: (length) => Str.slice(start, start + length)(chunk),
  });

const quotedBody = (chunk: string, start: number): string =>
  Str.replaceAll(ESCAPE, "$<char>")(Str.slice(start, quotedEnd(chunk, start))(chunk));

const literalIn = (chunk: string): Option.Option<Literal> =>
  pipe(
    Option.fromNullishOr(SNAPSHOT.exec(chunk)),
    Option.map((match) => {
      const start = match.index + match[START].length;
      const body = Option.match(groupOf("raw")(match), {
        onNone: () => quotedBody(chunk, start),
        onSome: (raw) => rawBody(chunk, start, Str.slice(PREFIX)(raw)),
      });
      return { chain: Str.slice(START, match.index)(chunk), body };
    }),
  );

const pathKey = (path: string): string => {
  if (!Str.startsWith(INPUT_MARK)(path)) {
    return path;
  }
  const rest = Str.slice(INPUT_MARK.length)(path);
  if (Str.startsWith(SLASH)(rest)) {
    return Str.slice(SLASH.length)(rest);
  }
  return rest;
};

const lineAt = (lines: readonly string[], index: number): string =>
  Option.getOrElse(Arr.get(lines, index), () => "");

const findingAt = (lines: readonly string[], index: number): Option.Option<string> =>
  Option.gen(function* finding() {
    const header = yield* Option.fromNullishOr(HEADER.exec(lineAt(lines, index)));
    const arrow = yield* Option.fromNullishOr(ARROW.exec(lineAt(lines, index + NEXT)));
    const level = yield* groupOf("level")(header);
    const ident = yield* groupOf("ident")(header);
    const severity = yield* Option.fromNullishOr(LEVELS.get(level));
    const path = yield* groupOf("path")(arrow);
    const line = yield* groupOf("line")(arrow);
    const column = yield* groupOf("column")(arrow);
    return `${pathKey(path)}:${line}:${column} ${ident} ${severity}`;
  });

const findingsIn = (body: string): readonly string[] => {
  const lines = Str.split("\n")(body);
  const found = pipe(
    Arr.makeBy(lines.length, (index) => findingAt(lines, index)),
    Arr.flatMap(Option.toArray),
  );
  return Arr.sort(found, Str.Order);
};

const functionsIn = (source: string): readonly (readonly [string, string])[] => {
  const starts = Arr.fromIterable(Str.matchAll(FUNCTION)(source));
  return pipe(
    starts,
    Arr.map((match, index) => {
      const begin = match.index;
      const end = Option.match(Arr.get(starts, index + NEXT), {
        onNone: () => source.length,
        onSome: (next) => next.index,
      });
      const name = Option.getOrElse(groupOf("name")(match), () => "");
      return [name, Str.slice(begin, end)(source)] as const;
    }),
  );
};

const casesOfFunction =
  (file: string) =>
  ([name, body]: readonly [string, string]): readonly SnapshotCase[] =>
    pipe(
      Arr.drop(Str.split(ASSERT)(body), NEXT),
      Arr.flatMap((chunk) => Option.toArray(literalIn(chunk))),
      Arr.map((literal, index) => ({
        id: `${file}::${name}#${String(index)}`,
        invocation: invocationOf(literal.chain),
        expected: findingsIn(literal.body),
      })),
    );

const casesIn =
  (file: string) =>
  (source: string): readonly SnapshotCase[] =>
    pipe(functionsIn(source), Arr.flatMap(casesOfFunction(file)));

const knownIds = (text: string): readonly string[] =>
  pipe(
    Str.split("\n")(text),
    Arr.map((line) => Str.trim(Arr.headNonEmpty(Str.split(" #")(line)))),
    Arr.filter(Str.isNonEmpty),
  );

/** @hime5 fu4.test.integration.persona-flag */
const PERSONA = /^--persona=(?<value>\w+)$/u;

/** @hime5 fu4.test.integration.min-severity-flag */
const MIN_SEVERITY = /^--min-severity=(?<value>\w+)$/u;

/** @hime5 fu4.test.integration.min-confidence-flag */
const MIN_CONFIDENCE = /^--min-confidence=(?<value>\w+)$/u;

/** @hime5 fu4.test.integration.handled-flags */
const HANDLED = [PERSONA, MIN_SEVERITY, MIN_CONFIDENCE];

const valueOf =
  (pattern: RegExp) =>
  (args: readonly string[]): Option.Option<string> =>
    pipe(
      args,
      Arr.findFirst((arg) =>
        pipe(
          Option.fromNullishOr(pattern.exec(arg)),
          Option.flatMapNullishOr((match) => match.groups),
          Option.flatMapNullishOr((groups) => groups["value"]),
        ),
      ),
    );

const personaOf = (args: readonly string[]): string => {
  if (Arr.contains(args, "--pedantic")) {
    return "pedantic";
  }
  return Option.getOrElse(valueOf(PERSONA)(args), () => "regular");
};

const unhandledArgs = (args: readonly string[]): readonly string[] =>
  pipe(
    args,
    Arr.filter(
      (arg) =>
        arg !== "--pedantic" &&
        !pipe(
          HANDLED,
          Arr.some((pattern) => pattern.test(arg)),
        ),
    ),
  );

/** @hime5 fu4.test.integration.rules-file */
const RulesFile = Schema.Struct({ rules: Schema.optional(Schema.Unknown) });

const rulesOf = (text: Option.Option<string>): Option.Option<unknown> =>
  pipe(
    text,
    Option.map(parse),
    Option.flatMap(Schema.decodeUnknownOption(RulesFile)),
    Option.flatMapNullishOr((file) => file.rules),
  );

const configOf = (invocation: Invocation, rules: Option.Option<unknown>): Fu4Config => ({
  plugins: { probe: { rules: { probe } } },
  rules: { "probe/probe": "error" },
  settings: {
    zizmor: {
      ...Option.match(rules, { onNone: () => ({}), onSome: (value) => ({ rules: value }) }),
      persona: personaOf(invocation.args),
      ...Option.match(valueOf(MIN_SEVERITY)(invocation.args), {
        onNone: () => ({}),
        onSome: (value) => ({ minSeverity: value }),
      }),
      ...Option.match(valueOf(MIN_CONFIDENCE)(invocation.args), {
        onNone: () => ({}),
        onSome: (value) => ({ minConfidence: value }),
      }),
      online: false,
    },
  },
});

const filesUnder = Effect.fn("filesUnder")(function* filesUnder(root: string, input: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const full = path.join(root, input);
  const info = yield* fileSystem.stat(full);
  if (info.type !== "Directory") {
    return [{ file: input, shown: "" }];
  }
  const entries = yield* fileSystem.readDirectory(full, { recursive: true });
  return pipe(
    Arr.sort(entries, Str.Order),
    Arr.filter(isAuditable),
    Arr.map((entry) => ({ file: path.join(input, entry), shown: entry })),
  );
});

/** @hime5 fu4.test.integration.target */
interface Target {
  readonly file: string;
  readonly shown: string;
}

const lintTarget = Effect.fn("lintTarget")(function* lintTarget(
  root: string,
  config: Fu4Config,
  target: Target,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fileSystem.readFileString(path.join(root, target.file));
  const found = yield* lintText({
    root,
    path: target.file,
    kind: kindOf(target.file),
    text,
    config,
  });
  return pipe(
    found,
    Arr.map((diagnostic) => {
      const { finding, offset } = probedOf(diagnostic.message);
      const column = characterColumnOf(text)(offset) + ONE_BASED;
      return `${target.shown}:${String(finding.line)}:${String(column)} ${finding.ident} ${finding.severity}`;
    }),
  );
});

const reasonsOf = (invocation: Invocation): readonly string[] => [
  ...invocation.unsupported,
  ...pipe(
    unhandledArgs(invocation.args),
    Arr.map((arg) => `arg ${arg}`),
  ),
];

const run = Effect.fn("run")(function* run(root: string, entry: SnapshotCase) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const reasons = reasonsOf(entry.invocation);
  if (Arr.isReadonlyArrayNonEmpty(reasons)) {
    return { id: entry.id, want: entry.expected, have: [`not run: ${Arr.join(reasons, ", ")}`] };
  }
  const config = yield* Effect.transposeOption(
    pipe(
      entry.invocation.config,
      Option.map((file) => fileSystem.readFileString(path.join(root, file))),
    ),
  );
  const settings = configOf(entry.invocation, rulesOf(config));
  const targets = yield* Effect.forEach(
    entry.invocation.inputs,
    (input) => filesUnder(root, input),
    SEQUENTIAL,
  );
  const found = yield* Effect.forEach(
    Arr.flatten(targets),
    (target) => lintTarget(root, settings, target),
    SEQUENTIAL,
  );
  return { id: entry.id, want: entry.expected, have: Arr.sort(Arr.flatten(found), Str.Order) };
});

/** @hime5 fu4.test.integration.outcome */
interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

const differs = (outcome: Outcome): boolean =>
  !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

/** @hime5 fu4.test.integration.rust-extension */
const RUST = ".rs";

const casesOf = Effect.fn("casesOf")(function* casesOf(dir: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fileSystem.readDirectory(dir);
  const names = Arr.sort(entries, Str.Order);
  const sources = yield* Effect.forEach(
    names,
    (name) =>
      Effect.map(fileSystem.readFileString(path.join(dir, name)), (source) =>
        casesIn(path.basename(name, RUST))(source),
      ),
    SEQUENTIAL,
  );
  return Arr.flatten(sources);
});

/** @hime5 fu4.test.integration.verdict */
interface Verdict {
  readonly unexpected: readonly Outcome[];
  readonly fixed: readonly string[];
}

const verdictOf = (known: readonly string[], outcomes: readonly Outcome[]): Verdict => {
  const failing = pipe(outcomes, Arr.filter(differs));
  const failingIds = pipe(
    failing,
    Arr.map((outcome) => outcome.id),
  );
  return {
    unexpected: pipe(
      failing,
      Arr.filter((outcome) => !Arr.contains(known, outcome.id)),
    ),
    fixed: pipe(
      known,
      Arr.filter((id) => !Arr.contains(failingIds, id)),
    ),
  };
};

test("matches zizmor on its own integration tests", () =>
  Effect.gen(function* integration() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(import.meta.url));
    const base = path.dirname(file);
    const cases = yield* casesOf(path.join(base, ZIZMOR_TESTS));
    const outcomes = yield* Effect.forEach(
      cases,
      (entry) => run(path.join(base, INPUTS), entry),
      SEQUENTIAL,
    );
    const knownText = yield* fileSystem.readFileString(path.join(base, KNOWN));

    expect(cases.length).toBeGreaterThan(MINIMUM_CASES);
    expect(verdictOf(knownIds(knownText), outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

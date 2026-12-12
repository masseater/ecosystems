import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Order,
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

import { AUDITS } from "./concerns/index.ts";
import { inputOf } from "./input.ts";
import { findingsOf } from "./run.ts";
import { settingsOf } from "./settings.ts";

/** @hime5 fu4.test.conformance.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.conformance.fixtures */
const FIXTURES = "fixtures";

/** @hime5 fu4.test.conformance.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 fu4.test.conformance.start */
const START = 0;

/** @hime5 fu4.test.conformance.one-based */
const ONE_BASED = 1;

/** @hime5 fu4.test.conformance.first */
const FIRST = 1;

type Audit = (typeof AUDITS)[number];
type AuditInput = Option.Option.Value<ReturnType<ReturnType<ReturnType<typeof inputOf>>>>;
type ZizmorSettings = Result.Result.Success<ReturnType<ReturnType<typeof settingsOf>>>;
type Finding = Effect.Success<ReturnType<ReturnType<typeof findingsOf>>>[number];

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

/** @hime5 fu4.test.conformance.expected-finding */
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

/** @hime5 fu4.test.conformance.probe-message */
const ProbeMessage = Schema.fromJsonString(
  Schema.Struct({
    audit: Schema.String,
    index: Schema.Finite,
    offset: Schema.Finite,
    finding: ExpectedFinding,
  }),
);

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

/** @hime5 fu4.test.conformance.known-audits */
const KNOWN_AUDITS = pipe(
  AUDITS,
  Arr.map((audit) => audit.ident),
);

const probedOf = (message: string): typeof ProbeMessage.Type =>
  Result.getOrThrow(Schema.decodeResult(ProbeMessage)(message));

const expectedOf = (message: string): Expected => probedOf(message).finding;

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

/** @hime5 fu4.test.conformance.probe */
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

/** @hime5 fu4.test.conformance.ported */
const PORTED = new Set(
  pipe(
    AUDITS,
    Arr.map((audit) => audit.ident),
  ),
);

/** @hime5 fu4.test.conformance.case */
const Case = Schema.Struct({
  input: Schema.String,
  config: Schema.NullOr(Schema.String),
  findings: Schema.Array(ExpectedFinding),
});

/** @hime5 fu4.test.conformance.expected-json */
const ExpectedJson = Schema.fromJsonString(ExpectedFinding);

const keyOf = (entry: Expected): string =>
  Result.getOrThrow(Schema.encodeResult(ExpectedJson)(entry));

const sorted = (entries: readonly Expected[]): readonly string[] =>
  Arr.sort(pipe(entries, Arr.map(keyOf)), Order.String);

/** @hime5 fu4.test.conformance.rules-file */
const RulesFile = Schema.Struct({ rules: Schema.optional(Schema.Unknown) });

const rulesOf = (text: Option.Option<string>): Option.Option<unknown> =>
  pipe(
    text,
    Option.map(parse),
    Option.flatMap(Schema.decodeUnknownOption(RulesFile)),
    Option.flatMap((file) => Option.fromNullishOr(file.rules)),
  );

const configOf = (rules: Option.Option<unknown>): Fu4Config => ({
  plugins: { probe: { rules: { probe } } },
  rules: { "probe/probe": "error" },
  settings: {
    zizmor: {
      ...Option.match(rules, { onNone: () => ({}), onSome: (value) => ({ rules: value }) }),
      persona: "auditor",
      online: false,
    },
  },
});

const compare = Effect.fn("compare")(function* compare(inputs: string, entry: typeof Case.Type) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fileSystem.readFileString(path.join(inputs, entry.input));
  const config = yield* Option.fromNullishOr(entry.config).pipe(
    Option.map((file) => fileSystem.readFileString(path.join(inputs, file))),
    Effect.transposeOption,
  );
  const found = yield* lintText({
    root: inputs,
    path: entry.input,
    kind: kindOf(entry.input),
    text,
    config: pipe(config, rulesOf, configOf),
  });
  const have = pipe(
    found,
    Arr.map((diagnostic) => expectedOf(diagnostic.message)),
  );
  const want = pipe(
    entry.findings,
    Arr.filter((each) => PORTED.has(each.ident)),
  );
  return { input: entry.input, want: sorted(want), have: sorted(have) };
});

const differs = (outcome: {
  readonly want: readonly string[];
  readonly have: readonly string[];
}): boolean => !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

test("matches zizmor on its recorded corpus", () =>
  Effect.gen(function* corpus() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(import.meta.url));
    const base = path.join(path.dirname(file), FIXTURES);
    const raw = yield* fileSystem.readFileString(path.join(base, "expected.json"));
    const cases = yield* Schema.decodeEffect(Case.pipe(Schema.Array, Schema.fromJsonString))(raw);
    const inputs = path.join(base, "inputs");
    const outcomes = yield* Effect.forEach(cases, (entry) => compare(inputs, entry), SEQUENTIAL);

    expect(pipe(outcomes, Arr.filter(differs))).toStrictEqual([]);
  }).pipe(services.runPromise));

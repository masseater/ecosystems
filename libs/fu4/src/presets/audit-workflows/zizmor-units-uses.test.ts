import { isDeepStrictEqual } from "node:util";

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
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { AUDITS } from "#/presets/audit-workflows/concerns/index.ts";
import type { ControlExpr } from "#/presets/audit-workflows/coordinate-model.ts";

import { parseRepository } from "./common.ts";
import { loadConfig } from "./config-decode.ts";
import { evaluateControl } from "./control.ts";
import { parsePattern, patternKey, patternMatches, urlRef, usesRef } from "./uses.ts";
import type { UsesPattern } from "./uses.ts";

/** @hime5 fu4.test.zizmor-units-uses.id */
const id = Schema.String;

/** @hime5 fu4.test.zizmor-units-uses.pattern-schema */
const PatternSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("exact-with-ref"),
    owner: Schema.String,
    repo: Schema.String,
    subpath: Schema.NullOr(Schema.String),
    gitRef: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("exact-path"),
    owner: Schema.String,
    repo: Schema.String,
    subpath: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("exact-repo"), owner: Schema.String, repo: Schema.String }),
  Schema.Struct({ type: Schema.Literal("in-repo"), owner: Schema.String, repo: Schema.String }),
  Schema.Struct({ type: Schema.Literal("in-owner"), owner: Schema.String }),
  Schema.Struct({ type: Schema.Literal("any") }),
]);

type RecordedPattern = typeof PatternSchema.Type;

/** @hime5 fu4.test.zizmor-units-uses.patterns */
const Patterns = Schema.Array(PatternSchema);

/** @hime5 fu4.test.zizmor-units-uses.version-schema */
const VersionSchema = Schema.Struct({
  raw: Schema.String,
  major: Schema.Int,
  minor: Schema.Int,
  patch: Schema.Int,
});

/** @hime5 fu4.test.zizmor-units-uses.field-type-schema */
const FieldTypeSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["boolean", "free-string"]) }),
  Schema.Struct({ type: Schema.Literal("exact"), items: Schema.Array(Schema.String) }),
]);

/** @hime5 fu4.test.zizmor-units-uses.lazy-control */
type LazyControl = () => Schema.Codec<ControlExpr>;

const allMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("all"), exprs: Schema.Array(Schema.suspend(lazy)) });

const anyMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("any"), exprs: Schema.Array(Schema.suspend(lazy)) });

const notMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("not"), expr: Schema.suspend(lazy) });

const ControlSchema: Schema.Codec<ControlExpr> = Schema.Union([
  Schema.Struct({ type: Schema.Literal("version-less-than"), version: VersionSchema }),
  Schema.Struct({
    type: Schema.Literal("field"),
    toggle: Schema.Literals(["opt-in", "opt-out"]),
    field: Schema.String,
    fieldType: FieldTypeSchema,
    satisfiedByDefault: Schema.Boolean,
  }),
  allMember(() => ControlSchema),
  anyMember(() => ControlSchema),
  notMember(() => ControlSchema),
]);

/** @hime5 fu4.test.zizmor-units-uses.origin-schema */
const OriginSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["default", "input"]), field: Schema.String }),
  Schema.Struct({ type: Schema.Literals(["uses-ref", "with-expression"]) }),
]);

/** @hime5 fu4.test.zizmor-units-uses.env-schema */
const EnvSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("string"), value: Schema.String }),
  Schema.Struct({ type: Schema.Literal("number"), value: Schema.Finite }),
  Schema.Struct({ type: Schema.Literal("boolean"), value: Schema.Boolean }),
]);

/** @hime5 fu4.test.zizmor-units-uses.input */
const Input = Schema.Tuple([Schema.String, EnvSchema]);

/** @hime5 fu4.test.zizmor-units-uses.origins */
const Origins = Schema.Array(OriginSchema);

/** @hime5 fu4.test.zizmor-units-uses.evaluation-schema */
const EvaluationSchema = Schema.Struct({ verdict: Schema.String, origins: Origins });

/** @hime5 fu4.test.zizmor-units-uses.instance */
const Instance = Schema.Struct({ rules: Schema.Unknown });

/** @hime5 fu4.test.zizmor-units-uses.pattern-parse-case */
const PatternParseCase = Schema.Struct({
  id,
  input: Schema.String,
  result: Schema.NullOr(PatternSchema),
});

/** @hime5 fu4.test.zizmor-units-uses.pattern-order-case */
const PatternOrderCase = Schema.Struct({ id, input: Patterns, output: Patterns });

/** @hime5 fu4.test.zizmor-units-uses.url-case */
const UrlCase = Schema.Struct({
  id,
  url: Schema.String,
  gitRef: Schema.String,
  pattern: PatternSchema,
  result: Schema.Boolean,
});

/** @hime5 fu4.test.zizmor-units-uses.uses-case */
const UsesCase = Schema.Struct({
  id,
  uses: Schema.String,
  pattern: PatternSchema,
  result: Schema.Boolean,
});

/** @hime5 fu4.test.zizmor-units-uses.control-case */
const ControlCase = Schema.Struct({
  id,
  control: ControlSchema,
  uses: Schema.String,
  inputs: Schema.Array(Input),
  result: EvaluationSchema,
});

/** @hime5 fu4.test.zizmor-units-uses.config-case */
const ConfigCase = Schema.Struct({ id, instance: Instance, valid: Schema.Boolean });

/** @hime5 fu4.test.zizmor-units-uses.recorded */
const Recorded = Schema.fromJsonString(
  Schema.Struct({
    usesPatternParse: Schema.Array(PatternParseCase),
    usesPatternOrder: Schema.Array(PatternOrderCase),
    usesPatternMatchesUrl: Schema.Array(UrlCase),
    usesPatternMatchesUses: Schema.Array(UsesCase),
    controlEval: Schema.Array(ControlCase),
    configSchema: Schema.Array(ConfigCase),
  }),
);

type Units = typeof Recorded.Type;

/** @hime5 fu4.test.zizmor-units-uses.outcome */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.zizmor-units-uses.fixture */
const FIXTURE = "fixtures/zizmor-units/units.json";

const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

const verdictOf =
  (known: readonly string[]) =>
  (outcomes: readonly Outcome[]): { unexpected: readonly Outcome[]; fixed: readonly string[] } => {
    const failing = pipe(outcomes, Arr.filter(differs));
    const failed = (outcomeId: string): boolean =>
      pipe(
        failing,
        Arr.some((outcome) => outcome.id === outcomeId),
      );
    const ids = new Set(
      pipe(
        outcomes,
        Arr.map((outcome) => outcome.id),
      ),
    );
    return {
      unexpected: pipe(
        failing,
        Arr.filter((outcome) => !Arr.contains(known, outcome.id)),
      ),
      fixed: pipe(
        known,
        Arr.filter((knownId) => ids.has(knownId) && !failed(knownId)),
      ),
    };
  };

type Case<Kind extends keyof Units> = Units[Kind][number];

const patternOf = (recorded: RecordedPattern): UsesPattern => {
  if (recorded.type === "exact-with-ref") {
    return { ...recorded, subpath: Option.fromNullishOr(recorded.subpath) };
  }
  return recorded;
};

const patternJson = (pattern: UsesPattern): unknown => {
  if (pattern.type === "exact-with-ref") {
    return { ...pattern, subpath: Option.getOrNull(pattern.subpath) };
  }
  return pattern;
};

const remoteOf = (
  text: string,
): { href: string; protocol: string; hostname: string; pathname: string } => {
  const url = new URL(text);
  return { href: url.href, protocol: url.protocol, hostname: url.hostname, pathname: url.pathname };
};

const usesMatched = (found: Case<"usesPatternMatchesUses">): unknown =>
  Result.match(parseRepository(found.uses), {
    onFailure: () => "unparsed",
    onSuccess: (uses) => patternMatches(patternOf(found.pattern))(usesRef(uses)),
  });

const evaluated = (found: Case<"controlEval">): unknown =>
  Result.match(parseRepository(found.uses), {
    onFailure: () => "unparsed",
    onSuccess: (uses) =>
      evaluateControl({ uses, comments: [], inputs: new Map(found.inputs) })(found.control),
  });

const patternOrder = Order.mapInput(
  Order.Tuple([Order.Number, Order.Array(Order.String)]),
  patternKey,
);

const parsedPattern = (found: Case<"usesPatternParse">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(
    Result.getSuccess(parsePattern(found.input)),
    Option.map(patternJson),
    Option.getOrNull,
  ),
});

const ordered = (found: Case<"usesPatternOrder">): Outcome => {
  const patterns = pipe(found.input, Arr.map(patternOf));
  return {
    id: found.id,
    want: found.output,
    have: pipe(Arr.sort(patterns, patternOrder), Arr.map(patternJson)),
  };
};

const urlMatched = (found: Case<"usesPatternMatchesUrl">): Outcome => {
  const ref = urlRef(remoteOf(found.url))(found.gitRef);
  return { id: found.id, want: found.result, have: patternMatches(patternOf(found.pattern))(ref) };
};

/** @hime5 fu4.test.zizmor-units-uses.known-audits */
const KNOWN_AUDITS = pipe(
  AUDITS,
  Arr.map((audit) => audit.ident),
);

const configLoaded = (found: Case<"configSchema">): Outcome => ({
  id: found.id,
  want: found.valid,
  have: Result.isSuccess(loadConfig(KNOWN_AUDITS)(found.instance.rules)),
});

const outcomesOf = (units: Units): readonly Outcome[] => [
  ...pipe(units.usesPatternParse, Arr.map(parsedPattern)),
  ...pipe(units.usesPatternOrder, Arr.map(ordered)),
  ...pipe(units.usesPatternMatchesUrl, Arr.map(urlMatched)),
  ...pipe(
    units.usesPatternMatchesUses,
    Arr.map((found) => ({ id: found.id, want: found.result, have: usesMatched(found) })),
  ),
  ...pipe(
    units.controlEval,
    Arr.map((found) => ({ id: found.id, want: found.result, have: evaluated(found) })),
  ),
  ...pipe(units.configSchema, Arr.map(configLoaded)),
];

/** @hime5 fu4.test.zizmor-units-uses.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.zizmor-units-uses.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for uses patterns, controls and config", () =>
  Effect.gen(function* matchesZizmorUses() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(outcomesOf(units));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

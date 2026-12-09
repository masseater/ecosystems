import { isDeepStrictEqual } from "node:util";

import { Array as Arr, Option, Result, Schema, pipe } from "effect";

import type { ControlExpr } from "#/presets/audit-workflows/coordinate-model.ts";
import { parseExpression } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Expr } from "#/presets/expression-tree/index.ts";

const isContext = (expr: Expr): expr is ContextExpr => expr.type === "context";

export const contextOf = (text: string): Option.Option<ContextExpr> =>
  pipe(
    Result.getSuccess(parseExpression(text)),
    Option.map((spanned) => spanned.expr),
    Option.filter(isContext),
  );

/** @hime5 fu4.test.zizmor-units.fenced */
const Fenced = Schema.Struct({ raw: Schema.String, start: Schema.Int, end: Schema.Int });

/** @hime5 fu4.test.zizmor-units.pattern-schema */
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

export type RecordedPattern = typeof PatternSchema.Type;

/** @hime5 fu4.test.zizmor-units.version-schema */
const VersionSchema = Schema.Struct({
  raw: Schema.String,
  major: Schema.Int,
  minor: Schema.Int,
  patch: Schema.Int,
});

/** @hime5 fu4.test.zizmor-units.field-type-schema */
const FieldTypeSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["boolean", "free-string"]) }),
  Schema.Struct({ type: Schema.Literal("exact"), items: Schema.Array(Schema.String) }),
]);

/** @hime5 fu4.test.zizmor-units.lazy-control */
type LazyControl = () => Schema.Codec<ControlExpr>;

const groupMember =
  (type: "all" | "any") =>
  (lazy: LazyControl): Schema.Codec<ControlExpr> =>
    Schema.Struct({ type: Schema.Literal(type), exprs: Schema.Array(Schema.suspend(lazy)) });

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
  groupMember("all")(() => ControlSchema),
  groupMember("any")(() => ControlSchema),
  notMember(() => ControlSchema),
]);

/** @hime5 fu4.test.zizmor-units.origin-schema */
const OriginSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["default", "input"]), field: Schema.String }),
  Schema.Struct({ type: Schema.Literals(["uses-ref", "with-expression"]) }),
]);

/** @hime5 fu4.test.zizmor-units.env-schema */
const EnvSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("string"), value: Schema.String }),
  Schema.Struct({ type: Schema.Literal("number"), value: Schema.Finite }),
  Schema.Struct({ type: Schema.Literal("boolean"), value: Schema.Boolean }),
]);

/** @hime5 fu4.test.zizmor-units.packet-schema */
const PacketSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("data"), data: Schema.String }),
  Schema.Struct({ type: Schema.Literals(["flush", "delim"]) }),
]);

/** @hime5 fu4.test.zizmor-units.id */
const id = Schema.String;

/** @hime5 fu4.test.zizmor-units.strings */
const Strings = Schema.Array(Schema.String);

/** @hime5 fu4.test.zizmor-units.capture */
const Capture = Schema.Struct({
  id,
  comment: Schema.String,
  capture: Schema.NullOr(Schema.String),
});

/** @hime5 fu4.test.zizmor-units.fences */
const Fences = Schema.Array(Fenced);

/** @hime5 fu4.test.zizmor-units.parsed-version */
const ParsedVersion = Schema.Struct({ major: Schema.Int, minor: Schema.Int, patch: Schema.Int });

/** @hime5 fu4.test.zizmor-units.patterns */
const Patterns = Schema.Array(PatternSchema);

/** @hime5 fu4.test.zizmor-units.route */
const Route = Schema.Array(Schema.Union([Schema.String, Schema.Int]));

/** @hime5 fu4.test.zizmor-units.expansion-schema */
const ExpansionSchema = Schema.Struct({ path: Schema.String, value: Schema.String, route: Route });

/** @hime5 fu4.test.zizmor-units.static-schema */
const StaticSchema = Schema.Struct({ context: Schema.String, result: Schema.Boolean });

/** @hime5 fu4.test.zizmor-units.input */
const Input = Schema.Tuple([Schema.String, EnvSchema]);

/** @hime5 fu4.test.zizmor-units.origins */
const Origins = Schema.Array(OriginSchema);

/** @hime5 fu4.test.zizmor-units.evaluation-schema */
const EvaluationSchema = Schema.Struct({ verdict: Schema.String, origins: Origins });

/** @hime5 fu4.test.zizmor-units.fixed-schema */
const FixedSchema = Schema.Struct({ type: Schema.Literal("fixed"), pattern: Schema.String });

/** @hime5 fu4.test.zizmor-units.configurable-schema */
const ConfigurableSchema = Schema.Struct({
  type: Schema.Literal("configurable"),
  pattern: Schema.String,
  control: ControlSchema,
});

/** @hime5 fu4.test.zizmor-units.instance */
const Instance = Schema.Struct({ rules: Schema.Unknown });

/** @hime5 fu4.test.zizmor-units.decoded */
const Decoded = Schema.Union([
  Schema.Struct({ packet: PacketSchema }),
  Schema.Struct({ error: Schema.String }),
]);

/** @hime5 fu4.test.zizmor-units.tag */
const Tag = Schema.Tuple([Schema.String, Schema.String]);

/** @hime5 fu4.test.zizmor-units.split-case */
const SplitCase = Schema.Struct({ id, input: Schema.String, output: Strings });

/** @hime5 fu4.test.zizmor-units.fenced-case */
const FencedCase = Schema.Struct({
  id,
  text: Schema.String,
  offset: Schema.Int,
  bare: Schema.String,
  raw: Schema.String,
  start: Schema.Int,
  end: Schema.Int,
});

/** @hime5 fu4.test.zizmor-units.all-fenced-case */
const AllFencedCase = Schema.Struct({ id, text: Schema.String, result: Fences });

/** @hime5 fu4.test.zizmor-units.input-fenced-case */
const InputFencedCase = Schema.Struct({
  id,
  input: Schema.Literals(["Action", "Workflow"]),
  source: Schema.String,
  result: Fences,
});

/** @hime5 fu4.test.zizmor-units.shell-case */
const ShellCase = Schema.Struct({ id, input: Schema.String, output: Schema.String });

/** @hime5 fu4.test.zizmor-units.env-case */
const EnvCase = Schema.Struct({ id, context: Schema.String, result: Schema.Boolean });

/** @hime5 fu4.test.zizmor-units.parse-case */
const ParseCase = Schema.Struct({ id, input: Schema.String, result: Schema.NullOr(ParsedVersion) });

/** @hime5 fu4.test.zizmor-units.compare-case */
const CompareCase = Schema.Struct({
  id,
  lhs: Schema.String,
  rhs: Schema.String,
  ordering: Schema.Literals(["Less", "Equal", "Greater"]),
});

/** @hime5 fu4.test.zizmor-units.pattern-parse-case */
const PatternParseCase = Schema.Struct({
  id,
  input: Schema.String,
  result: Schema.NullOr(PatternSchema),
});

/** @hime5 fu4.test.zizmor-units.pattern-order-case */
const PatternOrderCase = Schema.Struct({ id, input: Patterns, output: Patterns });

/** @hime5 fu4.test.zizmor-units.url-case */
const UrlCase = Schema.Struct({
  id,
  url: Schema.String,
  gitRef: Schema.String,
  pattern: PatternSchema,
  result: Schema.Boolean,
});

/** @hime5 fu4.test.zizmor-units.uses-case */
const UsesCase = Schema.Struct({
  id,
  uses: Schema.String,
  pattern: PatternSchema,
  result: Schema.Boolean,
});

/** @hime5 fu4.test.zizmor-units.matrix-case */
const MatrixCase = Schema.Struct({
  id,
  source: Schema.String,
  job: Schema.String,
  expansions: Schema.Array(ExpansionSchema),
  indirectlyExpanded: Schema.Boolean,
  indirectInclusions: Schema.Boolean,
  indirectExclusions: Schema.Boolean,
  static: Schema.Array(StaticSchema),
});

/** @hime5 fu4.test.zizmor-units.control-case */
const ControlCase = Schema.Struct({
  id,
  control: ControlSchema,
  uses: Schema.String,
  inputs: Schema.Array(Input),
  result: EvaluationSchema,
});

/** @hime5 fu4.test.zizmor-units.usage-case */
const UsageCase = Schema.Struct({
  id,
  source: Schema.String,
  step: Schema.Int,
  coordinate: Schema.Union([FixedSchema, ConfigurableSchema]),
  result: Schema.NullOr(Schema.Unknown),
});

/** @hime5 fu4.test.zizmor-units.config-case */
const ConfigCase = Schema.Struct({ id, instance: Instance, valid: Schema.Boolean });

/** @hime5 fu4.test.zizmor-units.encode-case */
const EncodeCase = Schema.Struct({ id, packet: PacketSchema, bytes: Schema.String });

/** @hime5 fu4.test.zizmor-units.decode-case */
const DecodeCase = Schema.Struct({ id, bytes: Schema.Array(Schema.Int), result: Decoded });

/** @hime5 fu4.test.zizmor-units.tag-case */
const TagCase = Schema.Struct({
  id,
  tags: Schema.Array(Tag),
  subpath: Schema.NullOr(Schema.String),
  commit: Schema.String,
  result: Schema.NullOr(Schema.String),
});

/** @hime5 fu4.test.zizmor-units.host-case */
const HostCase = Schema.Struct({ id, host: Schema.String, api: Schema.String });

/** @hime5 fu4.test.zizmor-units.recorded */
export const Recorded = Schema.fromJsonString(
  Schema.Struct({
    splitPatterns: Schema.Array(SplitCase),
    extractFenced: Schema.Array(FencedCase),
    extractAllFenced: Schema.Array(AllFencedCase),
    fencedInInput: Schema.Array(InputFencedCase),
    normalizeShell: Schema.Array(ShellCase),
    envIsStatic: Schema.Array(EnvCase),
    versionComment: Schema.Array(Capture),
    ratchetComment: Schema.Array(Capture),
    versionParse: Schema.Array(ParseCase),
    versionCompare: Schema.Array(CompareCase),
    usesPatternParse: Schema.Array(PatternParseCase),
    usesPatternOrder: Schema.Array(PatternOrderCase),
    usesPatternMatchesUrl: Schema.Array(UrlCase),
    usesPatternMatchesUses: Schema.Array(UsesCase),
    matrix: Schema.Array(MatrixCase),
    controlEval: Schema.Array(ControlCase),
    coordinateUsage: Schema.Array(UsageCase),
    configSchema: Schema.Array(ConfigCase),
    pktEncode: Schema.Array(EncodeCase),
    pktDecode: Schema.Array(DecodeCase),
    bestTag: Schema.Array(TagCase),
    githubHost: Schema.Array(HostCase),
  }),
);

export type Units = typeof Recorded.Type;

/** @hime5 fu4.test.zizmor-units.outcome */
export interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.zizmor-units.fixture */
export const FIXTURE = "fixtures/zizmor-units/units.json";

const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

export const verdictOf =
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

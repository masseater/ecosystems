import { isDeepStrictEqual } from "node:util";

import { Array as Arr, Option, Result, Schema, pipe } from "effect";

import type { ControlExpr } from "#/presets/audit-workflows/coordinate-model.ts";
import { parseExpression } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Expr } from "#/presets/expression-tree/index.ts";

/** Narrows a parsed expression to a context access. */
const isContext = (expr: Expr): expr is ContextExpr => expr.type === "context";

/** Parses text into a context access, used to feed recorded zizmor cases. */
export const contextOf = (text: string): Option.Option<ContextExpr> =>
  pipe(
    Result.getSuccess(parseExpression(text)),
    Option.map((spanned) => spanned.expr),
    Option.filter(isContext),
  );

/** Recorded shape of an expression found inside a template fence with its span. */
const Fenced = Schema.Struct({ raw: Schema.String, start: Schema.Int, end: Schema.Int });

/** Recorded shape of every kind of uses pattern zizmor parses. */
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

/** A uses pattern as zizmor recorded it. */
export type RecordedPattern = typeof PatternSchema.Type;

/** Recorded shape of a version with its raw text and numbers. */
const VersionSchema = Schema.Struct({
  raw: Schema.String,
  major: Schema.Int,
  minor: Schema.Int,
  patch: Schema.Int,
});

/** Recorded shape of the value type an action input accepts in a control expression. */
const FieldTypeSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["boolean", "free-string"]) }),
  Schema.Struct({ type: Schema.Literal("exact"), items: Schema.Array(Schema.String) }),
]);

/** Deferred reference to the control schema, so it can contain itself. */
type LazyControl = () => Schema.Codec<ControlExpr>;

/** Builds the recorded shape of an all or any group of control expressions. */
const groupMember =
  (type: "all" | "any") =>
  (lazy: LazyControl): Schema.Codec<ControlExpr> =>
    Schema.Struct({ type: Schema.Literal(type), exprs: Schema.Array(Schema.suspend(lazy)) });

/** Builds the recorded shape of a negated control expression. */
const notMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("not"), expr: Schema.suspend(lazy) });

/** Recorded shape of a control expression that decides when an action input protects a workflow. */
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

/** Recorded shape of where an evaluated input value came from. */
const OriginSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["default", "input"]), field: Schema.String }),
  Schema.Struct({ type: Schema.Literals(["uses-ref", "with-expression"]) }),
]);

/** Recorded shape of an environment value as a string, number or boolean. */
const EnvSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("string"), value: Schema.String }),
  Schema.Struct({ type: Schema.Literal("number"), value: Schema.Finite }),
  Schema.Struct({ type: Schema.Literal("boolean"), value: Schema.Boolean }),
]);

/** Recorded shape of a git pkt-line packet. */
const PacketSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("data"), data: Schema.String }),
  Schema.Struct({ type: Schema.Literals(["flush", "delim"]) }),
]);

/** Identifier every recorded case carries. */
const id = Schema.String;

/** Recorded list of strings. */
const Strings = Schema.Array(Schema.String);

/** Recorded case of a version or ratchet comment and the text captured from it. */
const Capture = Schema.Struct({
  id,
  comment: Schema.String,
  capture: Schema.NullOr(Schema.String),
});

/** Recorded list of fenced expressions. */
const Fences = Schema.Array(Fenced);

/** Recorded numbers of a parsed version. */
const ParsedVersion = Schema.Struct({ major: Schema.Int, minor: Schema.Int, patch: Schema.Int });

/** Recorded list of uses patterns. */
const Patterns = Schema.Array(PatternSchema);

/** Recorded path through a matrix value as keys and indexes. */
const Route = Schema.Array(Schema.Union([Schema.String, Schema.Int]));

/** Recorded matrix expansion with the value it yields and where it came from. */
const ExpansionSchema = Schema.Struct({ path: Schema.String, value: Schema.String, route: Route });

/** Recorded verdict on whether a context is static in a matrix. */
const StaticSchema = Schema.Struct({ context: Schema.String, result: Schema.Boolean });

/** Recorded action input name with its value. */
const Input = Schema.Tuple([Schema.String, EnvSchema]);

/** Recorded list of value origins. */
const Origins = Schema.Array(OriginSchema);

/** Recorded outcome of evaluating a control expression. */
const EvaluationSchema = Schema.Struct({ verdict: Schema.String, origins: Origins });

/** Recorded coordinate that matches a fixed uses pattern. */
const FixedSchema = Schema.Struct({ type: Schema.Literal("fixed"), pattern: Schema.String });

/** Recorded coordinate whose risk depends on a control expression. */
const ConfigurableSchema = Schema.Struct({
  type: Schema.Literal("configurable"),
  pattern: Schema.String,
  control: ControlSchema,
});

/** Recorded zizmor config instance whose rules are validated. */
const Instance = Schema.Struct({ rules: Schema.Unknown });

/** Recorded result of decoding pkt-line bytes, a packet or an error. */
const Decoded = Schema.Union([
  Schema.Struct({ packet: PacketSchema }),
  Schema.Struct({ error: Schema.String }),
]);

/** Recorded tag name and the commit it points at. */
const Tag = Schema.Tuple([Schema.String, Schema.String]);

/** Recorded case of splitting multi-line path patterns. */
const SplitCase = Schema.Struct({ id, input: Schema.String, output: Strings });

/** Recorded case of extracting one fenced expression at an offset. */
const FencedCase = Schema.Struct({
  id,
  text: Schema.String,
  offset: Schema.Int,
  bare: Schema.String,
  raw: Schema.String,
  start: Schema.Int,
  end: Schema.Int,
});

/** Recorded case of extracting every fenced expression in a text. */
const AllFencedCase = Schema.Struct({ id, text: Schema.String, result: Fences });

/** Recorded case of finding fenced expressions in an action or workflow input. */
const InputFencedCase = Schema.Struct({
  id,
  input: Schema.Literals(["Action", "Workflow"]),
  source: Schema.String,
  result: Fences,
});

/** Recorded case of normalizing a shell name. */
const ShellCase = Schema.Struct({ id, input: Schema.String, output: Schema.String });

/** Recorded case of deciding whether an env context is static. */
const EnvCase = Schema.Struct({ id, context: Schema.String, result: Schema.Boolean });

/** Recorded case of parsing a version string. */
const ParseCase = Schema.Struct({ id, input: Schema.String, result: Schema.NullOr(ParsedVersion) });

/** Recorded case of ordering two versions. */
const CompareCase = Schema.Struct({
  id,
  lhs: Schema.String,
  rhs: Schema.String,
  ordering: Schema.Literals(["Less", "Equal", "Greater"]),
});

/** Recorded case of parsing a uses pattern. */
const PatternParseCase = Schema.Struct({
  id,
  input: Schema.String,
  result: Schema.NullOr(PatternSchema),
});

/** Recorded case of sorting uses patterns by specificity. */
const PatternOrderCase = Schema.Struct({ id, input: Patterns, output: Patterns });

/** Recorded case of matching a repository URL and ref against a uses pattern. */
const UrlCase = Schema.Struct({
  id,
  url: Schema.String,
  gitRef: Schema.String,
  pattern: PatternSchema,
  result: Schema.Boolean,
});

/** Recorded case of matching a uses reference against a pattern. */
const UsesCase = Schema.Struct({
  id,
  uses: Schema.String,
  pattern: PatternSchema,
  result: Schema.Boolean,
});

/** Recorded case of expanding a job matrix and judging its contexts. */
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

/** Recorded case of evaluating a control expression against action inputs. */
const ControlCase = Schema.Struct({
  id,
  control: ControlSchema,
  uses: Schema.String,
  inputs: Schema.Array(Input),
  result: EvaluationSchema,
});

/** Recorded case of finding a risky coordinate in a workflow step. */
const UsageCase = Schema.Struct({
  id,
  source: Schema.String,
  step: Schema.Int,
  coordinate: Schema.Union([FixedSchema, ConfigurableSchema]),
  result: Schema.NullOr(Schema.Unknown),
});

/** Recorded case of validating a zizmor config. */
const ConfigCase = Schema.Struct({ id, instance: Instance, valid: Schema.Boolean });

/** Recorded case of encoding a pkt-line packet. */
const EncodeCase = Schema.Struct({ id, packet: PacketSchema, bytes: Schema.String });

/** Recorded case of decoding pkt-line bytes. */
const DecodeCase = Schema.Struct({ id, bytes: Schema.Array(Schema.Int), result: Decoded });

/** Recorded case of choosing the best tag for a commit. */
const TagCase = Schema.Struct({
  id,
  tags: Schema.Array(Tag),
  subpath: Schema.NullOr(Schema.String),
  commit: Schema.String,
  result: Schema.NullOr(Schema.String),
});

/** Recorded case of deriving the API URL of a GitHub host. */
const HostCase = Schema.Struct({ id, host: Schema.String, api: Schema.String });

/**
 * Decodes the unit cases recorded from zizmor, grouped by the function they exercise, so fu4 can be
 * checked against them.
 */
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

/** All unit cases recorded from zizmor. */
export type Units = typeof Recorded.Type;

/** Expected and actual results of one recorded case. */
export interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/**
 * Path of the JSON file that holds the unit cases recorded from zizmor.
 * @hime5 fu4.test.zizmor-units.fixture
 */
export const FIXTURE = "fixtures/zizmor-units/units.json";

/** Tells whether a case produced something other than what zizmor recorded. */
const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

/**
 * Splits outcomes into unexpected failures and known failures that now pass, so the list of known
 * gaps stays current.
 */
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

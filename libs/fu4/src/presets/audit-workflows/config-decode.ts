import {
  Array as Arr,
  Option,
  Order,
  Record as Rec,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";

import type {
  Config,
  IgnoreRule,
  PolicyEntry,
  RuleConfig,
  UnpinnedUsesPolicies,
  UsesPolicy,
  AllowDeny,
} from "#/presets/audit-workflows/config-model.ts";
import { USES_POLICIES, ACCESS } from "#/presets/audit-workflows/config-model.ts";
import { SEVERITIES } from "#/presets/audit-workflows/finding-model.ts";

import { parsePattern, patternKey } from "./uses.ts";

/** Outcome of reading part of a zizmor config: the value, or the error message to report. */
export type ParsedConfig<Value> = Result.Result<Value, string>;

/** Raw settings of one audit as written under its config key. */
type Mapping = Readonly<Record<string, unknown>>;

/**
 * Days a Dependabot update must wait when the dependabot-cooldown audit sets none.
 * @hime5 fu4.config-decode.default-cooldown
 */
const DEFAULT_COOLDOWN = 7;

/**
 * Lower bound a positive integer setting must exceed.
 * @hime5 fu4.config-decode.none
 */
const NONE = 0;

/**
 * Parts dropped before the line and column of an ignore entry, which are counted from one.
 * @hime5 fu4.config-decode.one-based
 */
const ONE_BASED = 1;

/**
 * Most trailing parts of an ignore entry read as its line and column.
 * @hime5 fu4.config-decode.position-parts
 */
const POSITION_PARTS = 2;

/**
 * Shape of a workflow filename an ignore entry must name.
 * @hime5 fu4.config-decode.yaml-file
 */
const YAML_FILE = /\.ya?ml$/u;

/**
 * Text of a positive integer without leading zeros, required for ignore line and column.
 * @hime5 fu4.config-decode.positive
 */
const POSITIVE = /^[1-9]\d*$/u;

/**
 * Decode options that reject keys the schema does not list, as zizmor does.
 * @hime5 fu4.config-decode.strict
 */
const STRICT = { onExcessProperty: "error" } as const;

/** Schema of a list of text values. */
const Strings = Schema.Array(Schema.String);

/** Schema of a finding severity name. */
const Severities = Schema.Literals(SEVERITIES);

/** Schema of a pinning policy name for unpinned-uses. */
const Policies = Schema.Literals(USES_POLICIES);

/** Schema of a whole number greater than zero. */
const PositiveInt = Schema.Int.check(Schema.isGreaterThan(NONE));

/** Schema of an untyped settings mapping. */
const RawMapping = Schema.Record(Schema.String, Schema.Unknown);

/** Schema of a rule's remap block, which may override the severity of its findings. */
const Remap = Schema.Struct({
  severity: Severities.pipe(Schema.NullOr, Schema.optionalKey),
});

/** Schema of one audit's entry under rules: disable, ignore list, config and remap. */
const RawRule = Schema.Struct({
  disable: Schema.optionalKey(Schema.Boolean),
  ignore: Schema.optionalKey(Strings),
  config: RawMapping.pipe(Schema.NullOr, Schema.optionalKey),
  remap: Remap.pipe(Schema.NullOr, Schema.optionalKey),
});

/** Schema of the rules mapping, which may be absent. */
const RawRules = Schema.NullishOr(Schema.Record(Schema.String, RawRule));

/** Schema of dependabot-cooldown settings. */
const Cooldown = Schema.Struct({
  days: Schema.optionalKey(PositiveInt),
});

/** Schema of forbidden-uses settings, either an allow list or a deny list. */
const Forbidden = Schema.Union([
  Schema.Struct({ allow: Strings }),
  Schema.Struct({ deny: Strings }),
]);

/** Schema of settings that hold only an allow list. */
const Allow = Schema.Struct({ allow: Schema.optionalKey(Strings) });

/** Schema of unpinned-uses settings, mapping patterns to pinning policies. */
const Unpinned = Schema.Struct({
  policies: Schema.optionalKey(Schema.Record(Schema.String, Policies)),
});

/** Schema of self-hosted-runner settings: denied runner labels and allowed runner groups. */
const Runner = Schema.Struct({
  "deny-runners": Schema.optionalKey(Strings),
  "allow-groups": Schema.optionalKey(Strings),
});

/** Schema decoder from unknown input to a value or a schema error. */
type Decode<Value> = (input: unknown) => Result.Result<Value, Schema.SchemaError>;

/** Text of a schema error, reported as the config error. */
const messageOf = (issue: Schema.SchemaError): string => issue.message;

/** Reads optional text as a positive number, failing when it is not one. */
const positiveOf = (text: Option.Option<string>): ParsedConfig<Option.Option<number>> =>
  Option.match(text, {
    onNone: () => Result.succeed(Option.none()),
    onSome: (each) =>
      Result.liftPredicate(
        Option.some(Number(each)),
        () => POSITIVE.test(each),
        () => "invalid number (must be 1-based)",
      ),
  });

/** Reads an ignore entry of the form file.yml:line:column, with line and column optional. */
const ignoreRule = (value: string): ParsedConfig<IgnoreRule> => {
  const parts = Str.split(":")(value);
  const positions = Arr.takeRight(Arr.drop(parts, ONE_BASED), POSITION_PARTS);
  const filename = Arr.join(Arr.dropRight(parts, positions.length), ":");
  const [line, column] = positions;
  if (!YAML_FILE.test(filename)) {
    return Result.fail(`invalid workflow filename: ${filename}`);
  }
  return Result.gen(function* decode() {
    const lineOf = yield* positiveOf(Option.fromNullishOr(line));
    const columnOf = yield* positiveOf(Option.fromNullishOr(column));
    return { filename, line: lineOf, column: columnOf };
  });
};

/** Turns a raw rule entry into its configuration, reading its ignores and severity override. */
const ruleOf = (raw: typeof RawRule.Type): ParsedConfig<RuleConfig> =>
  pipe(
    raw.ignore ?? [],
    Arr.map(ignoreRule),
    Result.all,
    Result.map((ignore) => ({
      disable: raw.disable === true,
      ignore,
      config: Option.fromNullishOr(raw.config),
      remap: pipe(
        Option.fromNullishOr(raw.remap),
        Option.flatMap((remap) => Option.fromNullishOr(remap.severity)),
      ),
    })),
  );

/** Reads one audit's raw rule into an identifier and configuration pair. */
const ruleEntry = ([ident, raw]: readonly [string, typeof RawRule.Type]): ParsedConfig<
  readonly [string, RuleConfig]
> =>
  pipe(
    ruleOf(raw),
    Result.map((rule) => [ident, rule] as const),
  );

/** Strict decoder of the rules mapping. */
const decodeRules = Schema.decodeUnknownResult(RawRules, STRICT);

/** Fails for an audit identifier that no registered audit has. */
const knownRule =
  (known: readonly string[]) =>
  (ident: string): ParsedConfig<string> =>
    Result.liftPredicate(
      ident,
      (each) => Arr.contains(known, each),
      (each) => `unknown audit: ${each}`,
    );

/** Reads the rules mapping, rejecting unknown audits and malformed entries. */
const rulesOf =
  (known: readonly string[]) =>
  (raw: unknown): ParsedConfig<ReadonlyMap<string, RuleConfig>> =>
    pipe(
      decodeRules(raw),
      Result.mapError(messageOf),
      Result.map((each) => Rec.toEntries(each ?? {})),
      Result.flatMap((entries) =>
        pipe(
          entries,
          Arr.map(([ident]) => knownRule(known)(ident)),
          Result.all,
          Result.map(() => entries),
        ),
      ),
      Result.flatMap((entries) => Result.all(pipe(entries, Arr.map(ruleEntry)))),
      Result.map((entries) => new Map(entries)),
    );

/**
 * Builds a reader for one audit's settings that decodes them when present and uses a fallback
 * otherwise.
 */
const settingOf =
  <Raw, Value>(decode: Decode<Raw>, fallback: () => Value) =>
  (finish: (decoded: Raw) => ParsedConfig<Value>) =>
  (config: Option.Option<Mapping>): ParsedConfig<Value> =>
    Option.match(config, {
      onNone: () => Result.succeed(fallback()),
      onSome: (each) => pipe(decode(each), Result.mapError(messageOf), Result.flatMap(finish)),
    });

/** Fallback giving an empty list. */
const noStrings = (): readonly string[] => [];

/** Reads the days Dependabot updates must wait, falling back to the default. */
const cooldownOf = settingOf(
  Schema.decodeUnknownResult(Cooldown, STRICT),
  () => DEFAULT_COOLDOWN,
)((each) => Result.succeed(each.days ?? DEFAULT_COOLDOWN));

/** Parses a list of uses patterns into an allow or deny policy. */
const patternsOf =
  (type: AllowDeny) =>
  (list: readonly string[]): ParsedConfig<Config["forbiddenUses"]> =>
    pipe(
      list,
      Arr.map(parsePattern),
      Result.all,
      Result.map((patterns) => Option.some({ type, patterns })),
    );

/** Reads the forbidden-uses allow or deny list, absent when not configured. */
const forbiddenOf = settingOf(
  Schema.decodeUnknownResult(Forbidden, STRICT),
  (): Config["forbiddenUses"] => Option.none(),
)((each) => {
  if ("allow" in each) {
    return patternsOf(ACCESS.allow)(each.allow);
  }
  return patternsOf(ACCESS.deny)(each.deny);
});

/** Reads the allow list of an audit's settings, empty when not configured. */
const allowOf = settingOf(
  Schema.decodeUnknownResult(Allow, STRICT),
  noStrings,
)((each) => Result.succeed(each.allow ?? []));

/** Lowercased names of secrets allowed outside an environment, always including github_token. */
const secretsOf = (config: Option.Option<Mapping>): ParsedConfig<ReadonlySet<string>> =>
  pipe(
    allowOf(config),
    Result.map((list) => new Set([...pipe(list, Arr.map(Str.toLowerCase)), "github_token"])),
  );

/** Actions exempted from the known-vulnerable-actions audit. */
const knownVulnerableOf = (config: Option.Option<Mapping>): ParsedConfig<ReadonlySet<string>> =>
  pipe(
    allowOf(config),
    Result.map((list) => new Set(list)),
  );

/** Reads the denied runner labels and allowed runner groups of self-hosted-runner. */
const runnersOf = settingOf(
  Schema.decodeUnknownResult(Runner, STRICT),
  (): readonly [ReadonlySet<string>, ReadonlySet<string>] => [new Set(), new Set()],
)((each) => Result.succeed([new Set(each["deny-runners"]), new Set(each["allow-groups"])]));

/** Reads one pattern and pinning policy, rejecting exact patterns with a ref. */
const policyEntry = ([text, policy]: readonly [string, UsesPolicy]): ParsedConfig<PolicyEntry> =>
  pipe(
    parsePattern(text),
    Result.flatMap((pattern) => {
      if (pattern.type === "exact-with-ref") {
        return Result.fail(`cannot use exact ref patterns here: \`${text}\``);
      }
      return Result.succeed([pattern, policy] as const);
    }),
  );

/** Owner a pinning policy pattern applies to, blank for patterns without one. */
const ownerOf = ([pattern]: PolicyEntry): string => {
  if ("owner" in pattern) {
    return pattern.owner;
  }
  return "";
};

/** Ordering of policy entries from the most to the least specific pattern. */
const byPattern = Order.mapInput(
  Order.Tuple([Order.Number, Order.Array(Order.String)]),
  ([pattern]: PolicyEntry) => patternKey(pattern),
);

/**
 * Policy for actions no specific pattern matches, from the last catch-all pattern or hash pinning.
 */
const fallbackOf = (entries: readonly PolicyEntry[]): UsesPolicy =>
  pipe(
    entries,
    Arr.findLast(([pattern]) => pattern.type === "any"),
    Option.map(([, policy]) => policy),
    Option.getOrElse((): UsesPolicy => "hash-pin"),
  );

/** Groups specific pinning policies by owner, each group sorted by pattern specificity. */
const treeOf = (entries: readonly PolicyEntry[]): UnpinnedUsesPolicies["tree"] =>
  pipe(
    entries,
    Arr.filter(([pattern]) => pattern.type !== "any"),
    Arr.groupBy(ownerOf),
    Rec.map(Arr.sortBy(byPattern)),
    Rec.toEntries,
    (each) => new Map(each),
  );

/** Reads the raw pattern-to-policy mapping of unpinned-uses. */
const unpinnedOf = settingOf(
  Schema.decodeUnknownResult(Unpinned, STRICT),
  (): Readonly<Record<string, UsesPolicy>> => ({}),
)((each) => Result.succeed(each.policies ?? {}));

/** Reads the pinning policies of unpinned-uses into per-owner lists and a fallback. */
const policiesOf = (config: Option.Option<Mapping>): ParsedConfig<UnpinnedUsesPolicies> =>
  pipe(
    unpinnedOf(config),
    Result.flatMap((policies) => Result.all(pipe(Rec.toEntries(policies), Arr.map(policyEntry)))),
    Result.map((entries) => ({ tree: treeOf(entries), fallback: fallbackOf(entries) })),
  );

/** Settings mapping of one audit in the decoded rules, if it has one. */
const configOf =
  (rules: ReadonlyMap<string, RuleConfig>) =>
  (ident: string): Option.Option<Mapping> =>
    pipe(
      Option.fromNullishOr(rules.get(ident)),
      Option.flatMap((rule) => rule.config),
    );

/** Reads every audit-specific setting from the decoded rules into the full config. */
const withRules = (rules: ReadonlyMap<string, RuleConfig>): ParsedConfig<Config> => {
  const of = configOf(rules);
  const settings = {
    cooldownDays: cooldownOf(of("dependabot-cooldown")),
    forbiddenUses: forbiddenOf(of("forbidden-uses")),
    secretsAllow: secretsOf(of("secrets-outside-env")),
    unpinnedUses: policiesOf(of("unpinned-uses")),
    knownVulnerableAllow: knownVulnerableOf(of("known-vulnerable-actions")),
    runners: runnersOf(of("self-hosted-runner")),
  };
  return pipe(
    Result.all(settings),
    Result.map(({ runners: [denyRunners, allowGroups], ...rest }) => ({
      rules,
      denyRunners,
      allowGroups,
      ...rest,
    })),
  );
};

/**
 * Decodes a zizmor configuration into rules and audit settings, failing with a message on any
 * invalid part.
 */
export const loadConfig =
  (known: readonly string[]) =>
  (raw: unknown): ParsedConfig<Config> =>
    pipe(rulesOf(known)(raw), Result.flatMap(withRules));

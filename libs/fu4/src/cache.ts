import { fileURLToPath } from "node:url";

import { Array as Arr, Option, Order, Predicate, Record as Rec, Schema, pipe } from "effect";

import type { Diagnostic, InputKind, RuleOptions, Severity } from "#/config/index.ts";
import type { ActiveRule } from "#/rule/index.ts";

/** @hime5 fu4.cache.cache-directory */
export const CACHE_DIRECTORY = "node_modules/.cache/fu4/lint";

/** @hime5 fu4.cache.code-directory */
export const CODE_DIRECTORY = fileURLToPath(new URL(".", import.meta.url));

/** @hime5 fu4.cache.rule-spec */
interface RuleSpec {
  readonly id: string;
  readonly severity: Exclude<Severity, "off">;
  readonly options: RuleOptions;
  readonly kinds: readonly InputKind[];
}

/** @hime5 fu4.cache.cached-diagnostic-schema */
const CachedDiagnosticSchema = Schema.Struct({
  path: Schema.String,
  line: Schema.Finite,
  column: Schema.Finite,
  length: Schema.optionalKey(Schema.Finite),
  rule: Schema.String,
  message: Schema.String,
  detail: Schema.optionalKey(Schema.String),
  severity: Schema.Literals(["warn", "error"]),
});

/** @hime5 fu4.cache.cached-diagnostics-schema */
const CachedDiagnosticsSchema = Schema.Array(CachedDiagnosticSchema).pipe(Schema.fromJsonString);

/** @hime5 fu4.cache.json-string-schema */
const JsonStringSchema = Schema.fromJsonString(Schema.Unknown);

const decodeCachedDiagnostics = Schema.decodeUnknownOption(CachedDiagnosticsSchema);

const encodeCachedDiagnostics = Schema.encodeUnknownOption(CachedDiagnosticsSchema);

const encodeCanonicalJson = Schema.encodeUnknownOption(JsonStringSchema);

const byRuleSpecId: Order.Order<RuleSpec> = Order.mapInput(
  Order.String,
  (spec: RuleSpec) => spec.id,
);

/** @hime5 fu4.cache.canonicalizer */
type Canonicalizer = (candidate: unknown, active: ReadonlySet<object>) => Option.Option<unknown>;

const isPlainObject = (candidate: object): candidate is Readonly<Record<string, unknown>> => {
  const prototype: unknown = Object.getPrototypeOf(candidate);
  return prototype === Object.prototype || Predicate.isNull(prototype);
};

const canonicalizeElement = (
  element: unknown,
  active: ReadonlySet<object>,
  encode: Canonicalizer,
): Option.Option<unknown> => {
  if (Predicate.isUndefined(element)) {
    return Option.some(element);
  }
  return encode(element, active);
};

const canonicalizeArray = (
  candidate: readonly unknown[],
  active: ReadonlySet<object>,
  encode: Canonicalizer,
): Option.Option<readonly unknown[]> => {
  if (active.has(candidate)) {
    return Option.none();
  }
  const nextActive: ReadonlySet<object> = new Set([...active, candidate]);
  return Option.all(
    pipe(
      candidate,
      Arr.map((element) => canonicalizeElement(element, nextActive, encode)),
    ),
  );
};

const canonicalizeEntry = (
  entry: readonly [string, unknown],
  active: ReadonlySet<object>,
  encode: Canonicalizer,
): Option.Option<readonly [string, unknown]> => {
  const [key, property] = entry;
  return encode(property, active).pipe(
    Option.map((value): readonly [string, unknown] => [key, value]),
  );
};

const canonicalizeObject = (
  candidate: object,
  active: ReadonlySet<object>,
  encode: Canonicalizer,
): Option.Option<Readonly<Record<string, unknown>>> => {
  if (!isPlainObject(candidate) || active.has(candidate)) {
    return Option.none();
  }
  const nextActive: ReadonlySet<object> = new Set([...active, candidate]);
  const definedEntries = pipe(
    Arr.sort(Rec.keys(candidate), Order.String),
    Arr.map((key): readonly [string, unknown] => [key, candidate[key]]),
    Arr.filter(([, property]) => !Predicate.isUndefined(property)),
  );
  return Option.all(
    pipe(
      definedEntries,
      Arr.map((entry) => canonicalizeEntry(entry, nextActive, encode)),
    ),
  ).pipe(Option.map(Rec.fromEntries));
};

const canonicalize: Canonicalizer = (candidate, active) => {
  if (
    Predicate.isNull(candidate) ||
    Predicate.isBoolean(candidate) ||
    Predicate.isString(candidate)
  ) {
    return Option.some(candidate);
  }
  if (Predicate.isNumber(candidate)) {
    return Option.liftPredicate(candidate, Number.isFinite);
  }
  if (Arr.isArray(candidate)) {
    return canonicalizeArray(candidate, active, canonicalize);
  }
  if (Predicate.isObject(candidate)) {
    return canonicalizeObject(candidate, active, canonicalize);
  }
  return Option.none();
};

export const isOnlineSettings = (settings: Readonly<Record<string, unknown>>): boolean =>
  pipe(
    Rec.get(settings, "zizmor"),
    Option.filter(Predicate.isObject),
    Option.flatMap((zizmor) => Option.liftPredicate(zizmor, Predicate.hasProperty("online"))),
    Option.map((zizmor) => zizmor.online === true),
    Option.getOrElse(() => false),
  );

export const serializeRulesAndSettings = (
  rules: readonly ActiveRule[],
  settings: Readonly<Record<string, unknown>>,
): Option.Option<string> => {
  const ruleSpecs = Arr.sort(
    pipe(
      rules,
      Arr.map(({ id, severity, options, rule }): RuleSpec => ({
        id,
        severity,
        options,
        kinds: rule.meta.kinds ?? ["workflow"],
      })),
    ),
    byRuleSpecId,
  );
  return pipe(
    canonicalize({ rules: ruleSpecs, settings }, new Set()),
    Option.flatMap(encodeCanonicalJson),
  );
};

export const decodeDiagnostics = (text: string): Option.Option<readonly Diagnostic[]> =>
  decodeCachedDiagnostics(text);

export const encodeDiagnostics = (diagnostics: readonly Diagnostic[]): Option.Option<string> =>
  encodeCachedDiagnostics(diagnostics);

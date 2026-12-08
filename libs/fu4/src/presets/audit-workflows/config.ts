import { Array as Arr, Option, pipe } from "effect";

import type { RepositoryUses } from "#/presets/audit-workflows/common-model.ts";
import type {
  Config,
  IgnoreRule,
  RuleConfig,
  UnpinnedUsesPolicies,
  UsesPolicy,
} from "#/presets/audit-workflows/config-model.ts";
import type { Finding, Severity } from "#/presets/audit-workflows/finding-model.ts";

import { patternMatches, usesRef } from "./uses.ts";
import type { UsesPattern } from "./uses.ts";

/**
 * Offset from the zero-based rows and columns of findings to the one-based ones in ignore rules.
 * @hime5 fu4.audit-config.one-based
 */
const ONE_BASED = 1;

/**
 * Finds the unpinned uses policy for an action reference and the pattern that chose it, or the
 * fallback policy.
 */
export const policyFor =
  (policies: UnpinnedUsesPolicies) =>
  (uses: RepositoryUses): readonly [Option.Option<UsesPattern>, UsesPolicy] =>
    pipe(
      Option.fromNullishOr(policies.tree.get(uses.owner)),
      Option.flatMap(Arr.findFirst(([pattern]) => patternMatches(pattern)(usesRef(uses)))),
      Option.match({
        onNone: () => [Option.none(), policies.fallback] as const,
        onSome: ([pattern, policy]) => [Option.some(pattern), policy] as const,
      }),
    );

/** Reads the settings configured for one audit rule. */
const ruleFor =
  (config: Config) =>
  (ident: string): Option.Option<RuleConfig> =>
    Option.fromNullishOr(config.rules.get(ident));

/** Tells whether the config turns an audit rule off. */
export const disables =
  (config: Config) =>
  (ident: string): boolean =>
    pipe(
      ruleFor(config)(ident),
      Option.exists((rule) => rule.disable),
    );

/** Gives the severity the config assigns to a finding's rule instead of its own, if any. */
export const severityRemap =
  (config: Config) =>
  (found: Finding): Option.Option<Severity> =>
    pipe(
      ruleFor(config)(found.ident),
      Option.flatMap((rule) => rule.remap),
    );

/**
 * Tells whether a zero-based position matches an optional one-based position from an ignore rule.
 */
const matchesAt =
  (actual: number) =>
  (wanted: Option.Option<number>): boolean =>
    Option.match(wanted, {
      onNone: () => true,
      onSome: (value) => value === actual + ONE_BASED,
    });

/** Tells whether an ignore rule covers a finding location by line and column. */
const ignoresLocation =
  (location: Finding["locations"][number]) =>
  (rule: IgnoreRule): boolean =>
    matchesAt(location.concrete.start.row)(rule.line) &&
    (Option.isNone(rule.line) || matchesAt(location.concrete.start.column)(rule.column));

/** Tells whether the config ignores a finding in a file at one of its locations. */
export const configIgnores =
  (config: Config) =>
  (filename: string) =>
  (found: Finding): boolean => {
    const rules = pipe(
      ruleFor(config)(found.ident),
      Option.map((rule) => rule.ignore),
      Option.getOrElse((): readonly IgnoreRule[] => []),
      Arr.filter((each) => each.filename === filename),
    );
    return pipe(
      found.locations,
      Arr.some((location) => pipe(rules, Arr.some(ignoresLocation(location)))),
    );
  };

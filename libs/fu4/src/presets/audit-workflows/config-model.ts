import type { Option } from "effect";

import type { UsesPattern } from "#/presets/audit-workflows/uses.ts";

import type { Severity } from "./finding-model.ts";

/**
 * How strictly a uses clause must be pinned: anything, a ref, or a full commit hash.
 * @hime5 fu4.config-model.uses-policies
 */
export const USES_POLICIES = ["any", "ref-pin", "hash-pin"] as const;

/** Pinning requirement applied to actions that match a pattern. */
export type UsesPolicy = (typeof USES_POLICIES)[number];

/**
 * Forbidden-uses modes keyed by themselves, so a config names whether it allows or denies rather than spelling it.
 * @hime5 fu4.config-model.access-by-name
 */
export const ACCESS = { allow: "allow", deny: "deny" } as const;

/**
 * Whether a list of action patterns is the only ones allowed or the ones forbidden.
 * @hime5 fu4.config-model.allow-deny
 */
export const ALLOW_DENY = [ACCESS.allow, ACCESS.deny] as const;

/** Whether forbidden-uses patterns allow or deny the actions they match. */
export type AllowDeny = (typeof ALLOW_DENY)[number];

/**
 * A place where a rule's findings are silenced: a file, optionally narrowed to a line and column.
 */
export interface IgnoreRule {
  readonly filename: string;
  readonly line: Option.Option<number>;
  readonly column: Option.Option<number>;
}

/**
 * Per-rule settings from the audit configuration: whether it runs, where it is ignored, its options
 * and a severity override.
 */
export interface RuleConfig {
  readonly disable: boolean;
  readonly ignore: readonly IgnoreRule[];
  readonly config: Option.Option<Readonly<Record<string, unknown>>>;
  readonly remap: Option.Option<Severity>;
}

/** A uses pattern paired with the pinning requirement for the actions it matches. */
export type PolicyEntry = readonly [UsesPattern, UsesPolicy];

/** Pinning requirements indexed by owner, with the requirement used when no pattern matches. */
export interface UnpinnedUsesPolicies {
  readonly tree: ReadonlyMap<string, readonly PolicyEntry[]>;
  readonly fallback: UsesPolicy;
}

/** The decoded audit configuration that rules read their settings and allow lists from. */
export interface Config {
  readonly rules: ReadonlyMap<string, RuleConfig>;
  readonly cooldownDays: number;
  readonly forbiddenUses: Option.Option<{
    readonly type: AllowDeny;
    readonly patterns: readonly UsesPattern[];
  }>;
  readonly secretsAllow: ReadonlySet<string>;
  readonly unpinnedUses: UnpinnedUsesPolicies;
  readonly knownVulnerableAllow: ReadonlySet<string>;
  readonly denyRunners: ReadonlySet<string>;
  readonly allowGroups: ReadonlySet<string>;
}

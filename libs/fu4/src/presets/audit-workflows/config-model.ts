import type { Option } from "effect";

import type { UsesPattern } from "#/presets/audit-workflows/uses.ts";

import type { Severity } from "./finding-model.ts";

/** @hime5 fu4.config-model.uses-policy-by-name */
export const USES_POLICY = { any: "any", refPin: "ref-pin", hashPin: "hash-pin" } as const;

export const USES_POLICIES = [USES_POLICY.any, USES_POLICY.refPin, USES_POLICY.hashPin] as const;

export type UsesPolicy = (typeof USES_POLICIES)[number];

/**
 * @hime5 fu4.config-model.access-by-name
 * @hime5-distinct Workflow audit access lists are independent of Claude Code permission decisions
 */
export const ACCESS = { allow: "allow", deny: "deny" } as const;

export const ALLOW_DENY = [ACCESS.allow, ACCESS.deny] as const;

export type AllowDeny = (typeof ALLOW_DENY)[number];

/** @hime5 fu4.config-model.ignore-rule */
export interface IgnoreRule {
  readonly filename: string;
  readonly line: Option.Option<number>;
  readonly column: Option.Option<number>;
}

/** @hime5 fu4.config-model.rule-config */
export interface RuleConfig {
  readonly disable: boolean;
  readonly ignore: readonly IgnoreRule[];
  readonly config: Option.Option<Readonly<Record<string, unknown>>>;
  readonly remap: Option.Option<Severity>;
}

/** @hime5 fu4.config-model.policy-entry */
export type PolicyEntry = readonly [UsesPattern, UsesPolicy];

/** @hime5 fu4.config-model.unpinned-uses-policies */
export interface UnpinnedUsesPolicies {
  readonly tree: ReadonlyMap<string, readonly PolicyEntry[]>;
  readonly fallback: UsesPolicy;
}

/** @hime5 fu4.config-model.config */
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

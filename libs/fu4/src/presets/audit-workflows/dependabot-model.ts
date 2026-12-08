import type { Option } from "effect";

import type { AllowDeny } from "./config-model.ts";

/**
 * Days Dependabot waits after a release before proposing it, overall and per semver bump, each
 * absent when the config leaves it unset.
 */
export interface Cooldown {
  readonly defaultDays: Option.Option<number>;
  readonly semverMajorDays: Option.Option<number>;
  readonly semverMinorDays: Option.Option<number>;
  readonly semverPatchDays: Option.Option<number>;
}

/**
 * One entry of a Dependabot config's updates list, with the settings the workflow audit checks:
 * ecosystem, external code execution, cooldown and multi-ecosystem group.
 */
export interface UpdateModel {
  readonly packageEcosystem: string;
  readonly insecureExternalCodeExecution: AllowDeny;
  readonly cooldown: Option.Option<Cooldown>;
  readonly multiEcosystemGroup: Option.Option<string>;
}

/** A parsed dependabot.yml reduced to the update entries the workflow audit inspects. */
export interface DependabotModel {
  readonly updates: readonly UpdateModel[];
}

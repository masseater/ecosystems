import type { Option } from "effect";

import type { AllowDeny } from "./config-model.ts";

export interface Cooldown {
  readonly defaultDays: Option.Option<number>;
  readonly semverMajorDays: Option.Option<number>;
  readonly semverMinorDays: Option.Option<number>;
  readonly semverPatchDays: Option.Option<number>;
}

export interface UpdateModel {
  readonly packageEcosystem: string;
  readonly insecureExternalCodeExecution: AllowDeny;
  readonly cooldown: Option.Option<Cooldown>;
  readonly multiEcosystemGroup: Option.Option<string>;
}

export interface DependabotModel {
  readonly updates: readonly UpdateModel[];
}

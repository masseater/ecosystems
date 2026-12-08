import type { Option } from "effect";

import type { AllowDeny } from "./config-model.ts";

/** @hime5 fu4.dependabot-model.cooldown */
export interface Cooldown {
  readonly defaultDays: Option.Option<number>;
  readonly semverMajorDays: Option.Option<number>;
  readonly semverMinorDays: Option.Option<number>;
  readonly semverPatchDays: Option.Option<number>;
}

/** @hime5 fu4.dependabot-model.update-model */
export interface UpdateModel {
  readonly packageEcosystem: string;
  readonly insecureExternalCodeExecution: AllowDeny;
  readonly cooldown: Option.Option<Cooldown>;
  readonly multiEcosystemGroup: Option.Option<string>;
}

/** @hime5 fu4.dependabot-model.dependabot-model */
export interface DependabotModel {
  readonly updates: readonly UpdateModel[];
}

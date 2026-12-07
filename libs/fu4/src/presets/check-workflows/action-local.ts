import { Option, Result } from "effect";

import type { Project } from "#/config/index.ts";
import { findAction } from "#/presets/action/index.ts";
import type { Fail } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import type { ExecAction } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { checkInputs } from "./action-inputs.ts";
import { checkMetadata } from "./action-metadata.ts";

/** Reporter and project needed to find and check an action stored in the repository itself. */
export interface LocalActionEnv {
  readonly fail: Fail;
  readonly project: Project;
}

/**
 * Checks a step using an action from the repository: reports a missing or broken action, checks its
 * metadata once and the inputs the step passes.
 */
export const checkLocal =
  (env: LocalActionEnv) =>
  (uses: Text, exec: ExecAction): void => {
    for (const found of Option.toArray(findAction(env.project)(uses.value))) {
      if (Result.isFailure(found)) {
        env.fail(uses, found.failure);
      } else {
        const action = found.success;
        if (!action.cached) {
          checkMetadata({ fail: env.fail, project: env.project, action, uses });
        }
        const describe = `${quote(action.metadata.name)} defined at ${quote(uses.value)}`;
        checkInputs({ fail: env.fail, uses, describe })(action.metadata, exec);
      }
    }
  };

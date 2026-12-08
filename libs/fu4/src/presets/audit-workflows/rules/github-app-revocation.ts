import { Option } from "effect";

import type { EnvValue } from "#/presets/audit-workflows/common-model.ts";
import { toolkitBool } from "#/presets/audit-workflows/env.ts";
import { extracted } from "#/presets/audit-workflows/expressions.ts";
import type { Confidence } from "#/presets/audit-workflows/finding-model.ts";

/**
 * Confidence and message when an environment value turns off revoking the GitHub App token, high
 * when it is literally true and low when an expression decides it.
 */
export const revocation = (value: EnvValue): Option.Option<readonly [Confidence, string]> =>
  Option.match(toolkitBool(value), {
    onSome: (skip) =>
      Option.liftPredicate(["high", "token revocation disabled here"] as const, () => skip),
    onNone: () =>
      Option.liftPredicate(
        ["low", "token revocation conditionally disabled here"] as const,
        () => value.type === "string" && extracted(value.value).fenced,
      ),
  });

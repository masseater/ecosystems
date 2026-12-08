import { Array as Arr, Effect, Option, Result, pipe } from "effect";

import type { Audit, AuditContext } from "#/presets/audit-workflows/audit.ts";
import { PERSONAS, SEVERITIES } from "#/presets/audit-workflows/finding-model.ts";
import type { Finding } from "#/presets/audit-workflows/finding-model.ts";
import type { AuditInput } from "#/presets/audit-workflows/input-model.ts";

import { configIgnores, disables, severityRemap } from "./config.ts";
import { runAudit } from "./dispatch.ts";
import { build } from "./finding.ts";
import { pending } from "./produced.ts";
import { CONFIDENCES } from "./settings.ts";
import type { ZizmorSettings } from "./settings.ts";

/**
 * Tells whether a finding's level falls under the configured minimum in an ordered scale, so a
 * missing minimum hides nothing.
 */
const below = <Value>(
  order: readonly Value[],
  minimum: Option.Option<Value>,
  value: Value,
): boolean => Option.exists(minimum, (each) => order.indexOf(each) > order.indexOf(value));

/**
 * Applies the severity override a zizmor config gives an audit to one finding, keeping the original
 * when none is set.
 */
const remapped = (settings: ZizmorSettings, found: Finding): Finding => ({
  ...found,
  severity: Option.getOrElse(severityRemap(settings.config)(found), () => found.severity),
});

/**
 * Decides whether a finding survives the persona, inline ignores, config ignores and the minimum
 * severity and confidence.
 */
const visible =
  (settings: ZizmorSettings, input: AuditInput) =>
  (found: Finding): boolean =>
    !(
      PERSONAS.indexOf(settings.persona) > PERSONAS.indexOf(found.persona) ||
      found.ignored ||
      configIgnores(settings.config)(input.filename)(found) ||
      below(SEVERITIES, settings.minSeverity, found.severity) ||
      below(CONFIDENCES, settings.minConfidence, found.confidence)
    );

/**
 * Everything one audit needs to run against a workflow: the parsed input, the zizmor settings and
 * the shared context.
 */
export interface AuditRun extends Omit<AuditContext, "config"> {
  readonly input: AuditInput;
  readonly settings: ZizmorSettings;
}

/**
 * Runs one audit over a workflow and returns its finished findings after remapping and filtering,
 * or none when the config disables it.
 */
export const findingsOf =
  (audit: Audit) =>
  ({ input, settings, ...context }: AuditRun): Effect.Effect<readonly Finding[]> => {
    if (disables(settings.config)(audit.ident)) {
      return Effect.succeed([]);
    }
    const drafts = runAudit(audit)(input)({ config: settings.config, ...context });
    return Effect.map(pending(drafts), (all) =>
      pipe(
        all,
        Arr.map(build(input.document)),
        Result.all,
        Result.getOrElse((): readonly Finding[] => []),
        Arr.map((found) => remapped(settings, found)),
        Arr.filter(visible(settings, input)),
      ),
    );
  };

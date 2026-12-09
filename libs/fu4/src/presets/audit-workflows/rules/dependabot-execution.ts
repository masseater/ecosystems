import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { ACCESS } from "#/presets/audit-workflows/config-model.ts";
import {
  updateLocation,
  updateLocationWithGrip,
  updatesOf,
} from "#/presets/audit-workflows/dependabot.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";

/** @hime5 fu4.dependabot-execution.meta */
const meta = {
  ident: "dependabot-execution",
  desc: "external code execution in Dependabot updates",
} as const;

/** @hime5 fu4.dependabot-execution.audit */
export const dependabotExecution: Audit = {
  ...meta,
  dependabot: (dependabot) =>
    pipe(
      updatesOf(dependabot),
      Arr.filter((update) =>
        Option.exists(
          Arr.get(dependabot.model.updates, update.index),
          (model) => model.insecureExternalCodeExecution === ACCESS.allow,
        ),
      ),
      Arr.map((update) =>
        pipe(
          finding(meta),
          confidence(SEVERITY.high),
          severity(SEVERITY.high),
          atPath(
            updateLocation(update),
            withKeys("insecure-external-code-execution"),
            primary,
            annotated("enabled here"),
          ),
          at(updateLocationWithGrip(update)),
        ),
      ),
    ),
};

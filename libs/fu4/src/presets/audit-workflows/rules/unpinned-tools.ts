import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { ControlOrigin, Usage } from "#/presets/audit-workflows/coordinate-model.ts";
import { configurable, field, usageOf } from "#/presets/audit-workflows/coordinate.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft, Severity } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";

/**
 * Identifier and summary of the audit that flags setup actions installing an external tool at a
 * floating version.
 * @hime5 fu4.unpinned-tools.meta
 */
const meta = {
  ident: "unpinned-tools",
  desc: "action installs an unpinned external tool",
} as const;

/** Narrows a step location to its uses key. */
const USES = withKeys("uses");

/**
 * Setup actions and the version inputs whose latest or wildcard value, or absence, installs an
 * unpinned tool.
 * @hime5 fu4.unpinned-tools.coordinates
 */
const COORDINATES = [
  ...Arr.map(["aquasecurity/setup-trivy", "1password/load-secrets-action"], (pattern) =>
    configurable(pattern)(field("opt-in")("version")({ type: "exact", items: ["latest"] })(true)),
  ),
  configurable("extractions/setup-just")(
    field("opt-in")("just-version")({ type: "exact", items: ["*"] })(true),
  ),
  configurable("extractions/setup-crate")(
    field("opt-in")("version")({ type: "exact", items: ["*"] })(true),
  ),
];

/** Finds the input name behind the first origin of the given kind, default or explicit input. */
const fieldOf = (
  origins: readonly ControlOrigin[],
  type: "default" | "input",
): Option.Option<string> =>
  Arr.findFirst(origins, (origin) => {
    if (origin.type === type) {
      return Option.some(origin.field);
    }
    return Option.none();
  });

/**
 * Builds the finding for a step whose tool version is floating, either explicitly, conditionally or
 * by omission.
 */
const draftOf = (view: StepView, raw: string, usage: Usage): Option.Option<FindingDraft> => {
  const uses = withinText(raw)(withKeys("uses")(view.location));
  const viaInput =
    (level: Exclude<Severity, "informational" | "medium">, annotation: string) =>
    (name: string): FindingDraft =>
      pipe(
        finding(meta),
        confidence(level),
        severity(SEVERITY.medium),
        at(annotated("this action")(uses)),
        atPath(view.location, primary, withKeys("with", name), annotated(annotation)),
      );
  if (usage.type === "always") {
    return Option.none();
  }
  if (usage.type === "conditional") {
    return Option.map(
      fieldOf(usage.origins, "input"),
      viaInput(SEVERITY.low, "tool version may be unpinned"),
    );
  }
  return Option.match(fieldOf(usage.origins, "default"), {
    onSome: (name) => {
      const usesAt = withinText(raw);
      const omitted = annotated(`omitting \`${name}\` implicitly selects an unpinned tool version`);
      const located = atPath(view.location, primary, USES, usesAt, omitted);
      return Option.some(
        pipe(finding(meta), confidence(SEVERITY.high), severity(SEVERITY.medium), located),
      );
    },
    onNone: () =>
      Option.map(
        fieldOf(usage.origins, "input"),
        viaInput(SEVERITY.high, "selects an unpinned tool version"),
      ),
  });
};

/** Reports a repository action step that installs an unpinned tool. */
const step = (view: StepView): Drafts => {
  const { body } = view;
  if (!isRepositoryBody(body)) {
    return [];
  }
  const { raw } = body.uses;
  return pipe(
    Arr.findFirst(COORDINATES, (coordinate) => usageOf(coordinate)(view)),
    Option.flatMap((usage) => draftOf(view, raw, usage)),
    Option.toArray,
  );
};

/**
 * Audit reporting setup actions that install external tools without a pinned version.
 * @hime5 fu4.unpinned-tools.audit
 */
export const unpinnedTools: Audit = { ...meta, step, compositeStep: step };

import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
  tip,
} from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  keyOnly,
  primary,
  withinText,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import { normalizeShell } from "#/presets/audit-workflows/shell.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { usesMatches } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary of the audit for GitHub Actions features that are best avoided.
 * @hime5 fu4.misfeature.meta
 */
const meta = { ident: "misfeature", desc: "usage of GitHub Actions misfeatures" } as const;

/**
 * Shells GitHub Actions knows, whose scripts the other audits can analyze.
 * @hime5 fu4.misfeature.well-known-shells
 */
const WELL_KNOWN = new Set(["bash", "pwsh", "python", "sh", "powershell"]);

/**
 * Names of the Windows CMD shell, which limits script analysis.
 * @hime5 fu4.misfeature.cmd-shells
 */
const CMD = new Set(["cmd", "cmd.exe"]);

/** Recognizes a step that uses actions/setup-python. */
const isSetupPython = usesMatches("actions/setup-python");

/**
 * Finding for setup-python's pip-install input, which installs packages outside a virtual
 * environment.
 */
const uses = (view: StepView): Drafts => {
  const { body } = view;
  if (
    !isRepositoryBody(body) ||
    body.with.type !== "literal" ||
    !isSetupPython(body.uses) ||
    !body.with.value.has("pip-install")
  ) {
    return [];
  }
  return [
    pipe(
      finding(meta),
      atPath(view.location, withKeys("uses"), withinText(body.uses.raw), annotated("this action")),
      atPath(
        view.location,
        primary,
        withKeys("with", "pip-install"),
        annotated("installs packages in a brittle manner"),
      ),
      tip("always use a virtual environment to manage Python packages"),
      severity(SEVERITY.low),
      confidence(SEVERITY.high),
    ),
  ];
};

/** Findings for a run step using CMD or a shell GitHub Actions does not know. */
const run = (view: StepView): Drafts =>
  pipe(
    view.shell(),
    Option.toArray,
    Arr.flatMap(([raw, location]) => {
      const shell = normalizeShell(raw);
      if (WELL_KNOWN.has(shell)) {
        return [];
      }
      if (CMD.has(shell)) {
        return [
          pipe(
            finding(meta),
            confidence(SEVERITY.high),
            severity(SEVERITY.low),
            at(annotated("Windows CMD shell limits analysis")(view.locationWithGrip)),
            at(primary(location)),
            tip("use 'shell: pwsh' or 'shell: bash' for improved analysis"),
          ),
        ];
      }
      return [
        pipe(
          finding(meta),
          confidence(SEVERITY.high),
          severity(SEVERITY.low),
          persona(PERSONA.auditor),
          atPath(view.location, withKeys("run"), keyOnly, annotated("uses a non-well-known shell")),
          at(primary(location)),
          tip("use a shell that's well-known to GitHub Actions, like 'bash' or 'pwsh'"),
        ),
      ];
    }),
  );

/** Picks the run or uses check by the kind of step. */
const step = (view: StepView): Drafts => {
  if (view.body.type === "run") {
    return run(view);
  }
  return uses(view);
};

/**
 * Audit that flags brittle features such as setup-python's pip-install and unusual or CMD shells.
 * @hime5 fu4.misfeature.audit
 */
export const misfeature: Audit = { ...meta, step, compositeStep: step };

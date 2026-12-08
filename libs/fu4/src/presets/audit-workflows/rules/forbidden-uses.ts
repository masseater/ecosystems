import { Array as Arr, Option, pipe } from "effect";

import type { Audit, AuditContext, Drafts } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import {
  atPath,
  confidence,
  finding,
  persona,
  severity,
} from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { repoLocation } from "#/presets/audit-workflows/pre-commit.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { patternMatches, targetRef, targetText, usesRef } from "#/presets/audit-workflows/uses.ts";
import type { RepoRef } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary of the audit for actions the configuration denies.
 * @hime5 fu4.forbidden-uses.meta
 */
const meta = { ident: "forbidden-uses", desc: "forbidden action or repository used" } as const;

/**
 * Tells whether a repository is denied by the allow or deny list, or nothing when no list is
 * configured.
 */
const denied = (context: AuditContext, ref: RepoRef): Option.Option<boolean> =>
  pipe(
    context.config.forbiddenUses,
    Option.map((config) => {
      const matched = pipe(
        config.patterns,
        Arr.some((pattern) => patternMatches(pattern)(ref)),
      );
      if (config.type === "allow") {
        return !matched;
      }
      return matched;
    }),
  );

/** Flags a step that uses a denied action. */
const step = (view: StepView, context: AuditContext): Drafts => {
  const { body } = view;
  if (!isRepositoryBody(body) || !Option.contains(denied(context, usesRef(body.uses)), true)) {
    return [];
  }
  return [
    pipe(
      finding(meta),
      confidence(SEVERITY.high),
      severity(SEVERITY.high),
      persona(PERSONA.regular),
      atPath(
        view.location,
        primary,
        withKeys("uses"),
        withinText(body.uses.raw),
        annotated("use of this action is forbidden"),
      ),
    ),
  ];
};

/**
 * Audit that flags steps and pre-commit repositories using actions the configured allow or deny
 * list rejects.
 * @hime5 fu4.forbidden-uses.audit
 */
export const forbiddenUses: Audit = {
  ...meta,
  step,
  compositeStep: step,
  preCommitRepo: (repo, context) => {
    const { model } = repo;
    if (
      model.type !== "remote" ||
      !Option.contains(denied(context, targetRef(model.target)(model.rev)), true)
    ) {
      return [];
    }
    const text = targetText(model.target);
    return [
      pipe(
        finding(meta),
        confidence(SEVERITY.high),
        severity(SEVERITY.high),
        persona(PERSONA.regular),
        atPath(
          repoLocation(repo),
          withKeys("repo"),
          withinText(text),
          annotated("use of this repository is forbidden"),
          primary,
        ),
      ),
    ];
  },
};

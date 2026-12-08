import { Array as Arr, Result, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Confidence, Persona } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
} from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  hidden,
  primary,
  withinText,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { parsePattern, patternMatches, usesRef } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary of the audit for actions that only wrap tools the runner already has.
 * @hime5 fu4.superfluous-actions.meta
 */
const meta = {
  ident: "superfluous-actions",
  desc: "action functionality is already included by the runner",
} as const;

/**
 * Advice to commit and push with git directly instead of an action.
 * @hime5 fu4.superfluous-actions.git-commit-advice
 */
const GIT_COMMIT = "use `git add`, `git commit`, and `git push` in a script step";

/**
 * Advice to publish releases with the gh CLI instead of an action.
 * @hime5 fu4.superfluous-actions.gh-release-advice
 */
const GH_RELEASE = "use `gh release` in a script step";

/**
 * Third-party actions replaceable by a runner tool, each with its recommendation, persona and
 * confidence.
 * @hime5 fu4.superfluous-actions.superfluous
 */
const SUPERFLUOUS: readonly (readonly [string, string, Persona, Confidence])[] = [
  ["ncipollo/release-action", GH_RELEASE, "regular", SEVERITY.high],
  ["softprops/action-gh-release", GH_RELEASE, "regular", SEVERITY.high],
  ["elgohr/Github-Release-Action", GH_RELEASE, "regular", SEVERITY.high],
  [
    "peter-evans/create-pull-request",
    "use `gh pr create` in a script step",
    "pedantic",
    SEVERITY.low,
  ],
  [
    "peter-evans/create-or-update-comment",
    "use `gh pr comment` or `gh issue comment` in a script step",
    "pedantic",
    SEVERITY.low,
  ],
  ["dacbd/create-issue-action", "use `gh issue create` in a script step", "regular", SEVERITY.high],
  [
    "actions-ecosystem/action-add-labels",
    "use `gh issue edit --add-label` or `gh pr edit --add-label` in a script step",
    "regular",
    SEVERITY.high,
  ],
  [
    "actions-ecosystem/action-remove-labels",
    "use `gh issue edit --remove-label` or `gh pr edit --remove-label` in a script step",
    "regular",
    SEVERITY.high,
  ],
  [
    "svenstaro/upload-release-action",
    "use `gh release create` and `gh release upload` in a script step",
    "regular",
    SEVERITY.high,
  ],
  [
    "robinraju/release-downloader",
    "use `gh release download` in a script step",
    "regular",
    SEVERITY.high,
  ],
  [
    "addnab/docker-run-action",
    "use `docker run` in a script step, or use a container step",
    "regular",
    SEVERITY.high,
  ],
  ["sergeysova/jq-action", "use `jq` in a script step", "regular", SEVERITY.high],
  [
    "dtolnay/rust-toolchain",
    "use `rustup` and/or `cargo` in a script step",
    "pedantic",
    SEVERITY.medium,
  ],
  ["stefanzweifel/git-auto-commit-action", GIT_COMMIT, "pedantic", SEVERITY.low],
  ["EndBug/add-and-commit", GIT_COMMIT, "pedantic", SEVERITY.low],
];

/**
 * Superfluous action entries with their repository pattern parsed once for matching.
 * @hime5 fu4.superfluous-actions.patterns
 */
const PATTERNS = pipe(
  SUPERFLUOUS,
  Arr.map(([pattern, ...rest]) => [Result.getOrThrow(parsePattern(pattern)), ...rest] as const),
);

/**
 * Informational findings for a step whose action matches a superfluous entry, with the command to
 * use instead.
 */
const step = (view: StepView): Drafts => {
  const { body } = view;
  if (!isRepositoryBody(body)) {
    return [];
  }
  const { uses } = body;
  return pipe(
    PATTERNS,
    Arr.filter(([pattern]) => patternMatches(pattern)(usesRef(uses))),
    Arr.map(([, recommendation, level, certainty]) =>
      pipe(
        finding(meta),
        confidence(certainty),
        severity(SEVERITY.informational),
        persona(level),
        at(view.locationWithGrip),
        atPath(
          view.location,
          withKeys("uses"),
          withinText(uses.raw),
          annotated(recommendation),
          primary,
        ),
        at(hidden(view.location)),
      ),
    ),
  );
};

/**
 * Audit that suggests replacing actions whose work a script step with preinstalled tools can do,
 * cutting third-party code.
 * @hime5 fu4.superfluous-actions.audit
 */
export const superfluousActions: Audit = { ...meta, step, compositeStep: step };

import { Option, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { valueAt } from "#/presets/yaml/index.ts";

/**
 * Path of the lockfile that pins the actions of each workflow.
 * @hime5 fu4.lock.lockfile-path
 */
const LOCKFILE = ".github/workflows/actions.lock";

/** Tells whether the lockfile has an entry for a workflow, meaning its actions are pinned there. */
export const isLocked =
  (project: Project) =>
  (path: string): boolean =>
    pipe(
      project.parse(LOCKFILE),
      Option.flatMap((source) => Option.fromNullishOr(source.yaml)),
      Option.flatMap(valueAt("workflows")),
      Option.flatMap(valueAt(path)),
      Option.isSome,
    );

/** Audit run on each step of a workflow. */
export type StepAudit = NonNullable<Audit["step"]>;

/** Wraps a step audit so it reports nothing for workflows whose actions the lockfile pins. */
export const unlessLocked =
  (step: StepAudit): StepAudit =>
  (view, context) => {
    if (isLocked(context.project)(view.input.path)) {
      return [];
    }
    return step(view, context);
  };

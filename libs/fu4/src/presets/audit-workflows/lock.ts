import { Option, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { valueAt } from "#/presets/yaml/index.ts";

/** @hime5 fu4.lock.lockfile-path Path of the lockfile that pins the actions of each workflow. */
const LOCKFILE = ".github/workflows/actions.lock";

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

export type StepAudit = NonNullable<Audit["step"]>;

export const unlessLocked =
  (step: StepAudit): StepAudit =>
  (view, context) => {
    if (isLocked(context.project)(view.input.path)) {
      return [];
    }
    return step(view, context);
  };

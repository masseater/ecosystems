import { Option, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { valueAt } from "#/presets/yaml/index.ts";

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

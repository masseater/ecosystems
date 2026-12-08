import { findWorkspaceProjectsNoCheck } from "@pnpm/workspace.projects-reader";
import type { Project } from "@pnpm/workspace.projects-reader";
import { Effect } from "effect";

import { PnpmUnreadable } from "./unreadable.ts";

export type { Project } from "@pnpm/workspace.projects-reader";

export const findWorkspaceProjects = Effect.fn("findWorkspaceProjects")(
  function* findWorkspaceProjects(root: string, patterns: readonly string[]) {
    const projects: readonly Project[] = yield* Effect.tryPromise({
      try: () => findWorkspaceProjectsNoCheck(root, { patterns: [...patterns] }),
      catch: (cause) => PnpmUnreadable.make({ root, reason: String(cause) }),
    });
    return projects;
  },
);

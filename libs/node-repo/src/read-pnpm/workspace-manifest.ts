import { readWorkspaceManifest as readManifest } from "@pnpm/workspace.workspace-manifest-reader";
import type { WorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";
import { updateWorkspaceManifest as updateManifest } from "@pnpm/workspace.workspace-manifest-writer";
import { Effect, Option } from "effect";

import { PnpmUnreadable } from "./unreadable.ts";

export type { WorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";

/** Fields of the pnpm workspace file to change, any of them. */
export type WorkspaceFields = Partial<WorkspaceManifest>;

/** Turns a failure to read or write the workspace file into an error that names the repository. */
const unreadable =
  (root: string) =>
  (cause: unknown): PnpmUnreadable =>
    PnpmUnreadable.make({ root, reason: String(cause) });

/** Reads the pnpm workspace file of a repository, if it has one. */
export const readWorkspaceManifest = (
  root: string,
): Effect.Effect<Option.Option<WorkspaceManifest>, PnpmUnreadable> =>
  Effect.tryPromise({ try: () => readManifest(root), catch: unreadable(root) }).pipe(
    Effect.map(Option.fromUndefinedOr),
  );

/** Changes fields of the pnpm workspace file, keeping the rest as written. */
export const updateWorkspaceManifest = Effect.fn("updateWorkspaceManifest")(
  function* updateWorkspaceManifest(root: string, updatedFields: WorkspaceFields) {
    yield* Effect.tryPromise({
      try: () => updateManifest(root, { updatedFields }),
      catch: unreadable(root),
    });
  },
);

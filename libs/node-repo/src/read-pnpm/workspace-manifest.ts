import { readWorkspaceManifest as readManifest } from "@pnpm/workspace.workspace-manifest-reader";
import type { WorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";
import { updateWorkspaceManifest as updateManifest } from "@pnpm/workspace.workspace-manifest-writer";
import { Effect, Option } from "effect";

import { PnpmUnreadable } from "./unreadable.ts";

export type { WorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";

/** @hime5 node-repo.workspace-manifest.workspace-fields */
export type WorkspaceFields = Partial<WorkspaceManifest>;

const unreadable =
  (root: string) =>
  (cause: unknown): PnpmUnreadable =>
    PnpmUnreadable.make({ root, reason: String(cause) });

export const readWorkspaceManifest = (
  root: string,
): Effect.Effect<Option.Option<WorkspaceManifest>, PnpmUnreadable> =>
  Effect.tryPromise({ try: () => readManifest(root), catch: unreadable(root) }).pipe(
    Effect.map(Option.fromUndefinedOr),
  );

export const updateWorkspaceManifest = Effect.fn("updateWorkspaceManifest")(
  function* updateWorkspaceManifest(root: string, updatedFields: WorkspaceFields) {
    yield* Effect.tryPromise({
      try: () => updateManifest(root, { updatedFields }),
      catch: unreadable(root),
    });
  },
);

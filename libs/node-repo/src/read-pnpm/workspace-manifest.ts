import { readWorkspaceManifest as readManifest } from "@pnpm/workspace.workspace-manifest-reader";
import type { WorkspaceManifest as PnpmWorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";
import { updateWorkspaceManifest as updateManifest } from "@pnpm/workspace.workspace-manifest-writer";
import { Effect, Option } from "effect";

import { PnpmUnreadable } from "./unreadable.ts";

/** @hime5 node-repo.workspace-manifest.manifest */
export type WorkspaceManifest = PnpmWorkspaceManifest & { readonly registry?: string };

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

export const updateWorkspaceManifest = Effect.fn(function* updateWorkspaceManifest(
  root: string,
  updatedFields: WorkspaceFields,
) {
  yield* Effect.tryPromise({
    try: () => updateManifest(root, { updatedFields }),
    catch: unreadable(root),
  });
});

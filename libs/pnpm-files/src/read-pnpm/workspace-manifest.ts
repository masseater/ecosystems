import { readWorkspaceManifest as readManifest } from "@pnpm/workspace.workspace-manifest-reader";
import type { WorkspaceManifest as PnpmWorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";
import { updateWorkspaceManifest as updateManifest } from "@pnpm/workspace.workspace-manifest-writer";
import { Effect, Option, Predicate, pipe } from "effect";

import { oneChangeAtATime } from "#/one-change-at-a-time.ts";

import { PnpmUnreadable } from "./unreadable.ts";

/** @hime5 pnpm-files.workspace-manifest.manifest */
export type WorkspaceManifest = PnpmWorkspaceManifest & { readonly registry?: string };

export type WorkspaceFields = Partial<WorkspaceManifest>;

/** @hime5 pnpm-files.workspace-manifest.change */
type WorkspaceChange = WorkspaceFields | ((current: WorkspaceFields) => WorkspaceFields);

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

const fieldsOf = Effect.fn(function* fieldsOf(root: string, change: WorkspaceChange) {
  if (!Predicate.isFunction(change)) {
    return change;
  }
  const current = yield* readWorkspaceManifest(root);
  return change(
    pipe(
      current,
      Option.getOrElse((): WorkspaceFields => ({})),
    ),
  );
});

export const updateWorkspaceManifest = Effect.fn(function* updateWorkspaceManifest(
  root: string,
  change: WorkspaceChange,
) {
  const updatedFields = yield* fieldsOf(root, change);
  yield* Effect.tryPromise({
    try: () => updateManifest(root, { updatedFields }),
    catch: unreadable(root),
  });
}, oneChangeAtATime);

import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { findWorkspaceDir } from "@pnpm/workspace.root-finder";
import { PNPM_WORKSPACE_FILE } from "@r_masseater/glossary";
import {
  readWorkspaceManifest,
  updateWorkspaceManifest,
} from "@r_masseater/node-repo/kestrion/pnpm";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  Schema,
  Struct,
  pipe,
} from "effect";

import {
  INSTALLED_PATCHES_DIRECTORY,
  INSTALL_PATCHES_DIRECTORY,
  NO_DEPENDENCY_INSTALL,
} from "#/define-plugin/index.ts";
import type { DependencyInstall, PluginFile } from "#/define-plugin/index.ts";

import { patchFileName } from "./patch-file-name.ts";

const taggedError = Schema.TaggedError;

class RootUnreadable extends taggedError<RootUnreadable, { readonly brand: unique symbol }>()(
  "RootUnreadable",
  { directory: Schema.String, reason: Schema.String },
) {}

type ManifestError = Effect.Error<ReturnType<typeof readWorkspaceManifest>>;

type WorkspaceManifest = Option.Option.Value<
  Effect.Success<ReturnType<typeof readWorkspaceManifest>>
>;
type WorkspaceFields = Parameters<typeof updateWorkspaceManifest>[1];

const unreadable =
  (directory: string) =>
  (cause: unknown): RootUnreadable =>
    RootUnreadable.make({ directory, reason: String(cause) });

const workspaceRoot = (directory: string): Effect.Effect<Option.Option<string>, RootUnreadable> =>
  Effect.tryPromise({ try: () => findWorkspaceDir(directory), catch: unreadable(directory) }).pipe(
    Effect.map(Option.fromUndefinedOr),
  );

const registryFields = (manifest: WorkspaceManifest): WorkspaceFields =>
  pipe(
    Option.fromUndefinedOr(manifest.registry),
    Option.match({ onNone: () => ({}), onSome: (registry) => ({ registry }) }),
  );

const buildFields = (manifest: WorkspaceManifest): WorkspaceFields =>
  pipe(
    Option.fromUndefinedOr(manifest.allowBuilds),
    Option.filter((builds) => !Record.isEmptyRecord(builds)),
    Option.match({ onNone: () => ({}), onSome: (allowBuilds) => ({ allowBuilds }) }),
  );

const installedPatch = (path: Path.Path, file: string): string =>
  `${INSTALLED_PATCHES_DIRECTORY}/${patchFileName(path.basename(file))}`;

const patchFields = (path: Path.Path, patches: Readonly<Record<string, string>>): WorkspaceFields =>
  pipe(
    Option.liftPredicate(patches, (all) => !Record.isEmptyRecord(all)),
    Option.match({
      onNone: () => ({}),
      onSome: (all) => ({
        patchedDependencies: pipe(
          all,
          Record.map((file) => installedPatch(path, file)),
        ),
        allowUnusedPatches: true,
      }),
    }),
  );

const workspaceText = Effect.fn(function* workspaceText(fields: WorkspaceFields) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();
  yield* updateWorkspaceManifest(directory, fields);
  return yield* fs.readFileString(path.join(directory, PNPM_WORKSPACE_FILE));
});

const patchFiles = Effect.fn(function* patchFiles(
  root: string,
  patches: Readonly<Record<string, string>>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = Arr.dedupe(Record.values(patches));
  return yield* Effect.forEach(
    files,
    (file) =>
      fs.readFileString(path.resolve(root, file)).pipe(
        Effect.map((text): PluginFile => ({
          path: `${INSTALL_PATCHES_DIRECTORY}/${patchFileName(path.basename(file))}`,
          text,
        })),
      ),
    { concurrency: 1 },
  );
});

const installOf = Effect.fn(function* installOf(root: string, manifest: WorkspaceManifest) {
  const path = yield* Path.Path;
  const patches = manifest.patchedDependencies ?? {};
  const fields = {
    ...registryFields(manifest),
    ...buildFields(manifest),
    ...patchFields(path, patches),
  };
  const workspace = yield* Option.match(
    Option.liftPredicate(fields, (all) => Arr.isArrayNonEmpty(Struct.keys(all))),
    { onNone: () => Effect.succeed(""), onSome: (all) => Effect.scoped(workspaceText(all)) },
  );
  const files = yield* patchFiles(root, patches);
  const install: DependencyInstall = { workspace, patches: files };
  return install;
});

const locatedInstall = Effect.fn(function* locatedInstall(directory: string) {
  const root = yield* workspaceRoot(directory);
  const manifest = yield* root.pipe(Option.map(readWorkspaceManifest), Effect.transposeOption);
  const found = Option.all({ root, manifest: Option.flatten(manifest) });
  return yield* Option.match(found, {
    onNone: () => Effect.succeed(NO_DEPENDENCY_INSTALL),
    onSome: (located) => installOf(located.root, located.manifest),
  });
});

export const dependencyInstallAt = (
  directory: string,
): Effect.Effect<DependencyInstall, ManifestError | RootUnreadable> =>
  locatedInstall(directory).pipe(
    Effect.catchTag("PlatformError", (cause) => pipe(cause, unreadable(directory), Effect.fail)),
    Effect.provide([nodeFileSystem, nodePath]),
  );

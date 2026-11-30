import { optionalPeerNames } from "@r_masseater/masseater-utils/kestrion";
import type { PackageJson } from "@r_masseater/masseater-utils/kestrion";
import { findPackageJson } from "@r_masseater/masseater-utils/kestrion/node";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import { readManifest } from "#/entities/package/index.ts";
import { workspaceManifest } from "#/entities/workspace/index.ts";
import type { Problem, RuleName } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

import { overrideKeysOf } from "./override-resolution.ts";
import type { Overrides } from "./override-resolution.ts";

const RULE: RuleName = "removed-peer";
const MSCH = "@r_masseater/msch";
const WORKSPACE_FILE = "pnpm-workspace.yaml";
const REMOVED = "-";
const PARENT_SEPARATOR = ">";
const VERSION_SEPARATOR = "@";
const SCOPED_START = 1;

/** @internal */
export interface RequiredPeer {
  readonly peer: string;
  readonly dependent: string;
}

const packageNameOf = (selector: string): string =>
  pipe(
    Str.indexOf(VERSION_SEPARATOR)(Str.slice(SCOPED_START)(selector)),
    Option.match({
      onNone: () => selector,
      onSome: (index) => Str.slice(0, index + SCOPED_START)(selector),
    }),
  );

interface Removal {
  readonly key: string;
  readonly target: string;
  readonly parent: Option.Option<string>;
}

const removalOf = (key: string): Option.Option<Removal> =>
  pipe(
    Arr.matchRight(Str.split(key, PARENT_SEPARATOR), {
      onEmpty: () => Option.none<Removal>(),
      onNonEmpty: (parents, target) =>
        Option.some({
          key,
          target: packageNameOf(target),
          parent: pipe(Arr.last(parents), Option.map(packageNameOf)),
        }),
    }),
  );

const removesPeer =
  ({ target, parent }: Removal) =>
  ({ peer, dependent }: RequiredPeer): boolean =>
    peer === target && Option.match(parent, { onNone: () => true, onSome: (p) => p === dependent });

/** @internal */
export const removedPeerProblems = (
  file: string,
  source: string,
  overrides: Overrides,
  peers: readonly RequiredPeer[],
): readonly Problem[] => {
  const removed = pipe(
    Rec.toEntries(overrides),
    Arr.filter(([, value]) => value === REMOVED),
    Arr.flatMap(([key]) => Option.toArray(removalOf(key))),
  );
  return pipe(
    overrideKeysOf(source)(Rec.fromEntries(Arr.map(removed, ({ key }) => [key, REMOVED]))),
    Arr.flatMap((located) =>
      pipe(
        Arr.findFirst(removed, ({ key }) => key === located.key),
        Option.flatMap((removal) => Arr.findFirst(peers, removesPeer(removal))),
        Option.map(({ peer, dependent }): Problem => ({
          file,
          line: located.line,
          column: located.column,
          rule: RULE,
          message: `msch runs ${dependent}, which needs ${peer} as a peer, so removing ${peer} with the override ${located.key} breaks msch. Remove the override.`,
        })),
        Option.toArray,
      ),
    ),
  );
};

const installedManifest = Effect.fn("installedManifest")(function* installedManifest(
  name: string,
  base: string,
) {
  const files = yield* RepositoryFiles;
  return yield* pipe(
    findPackageJson(name, base),
    Option.match({
      onNone: () => Effect.succeed(Option.none<PackageJson>()),
      onSome: (file) => readManifest(files.dirname(file)),
    }),
  );
});

const requiredPeersOf = (dependent: string, manifest: PackageJson): readonly RequiredPeer[] =>
  pipe(
    Rec.keys(manifest.peerDependencies ?? {}),
    Arr.difference(optionalPeerNames(manifest)),
    Arr.map((peer) => ({ peer, dependent })),
  );

const mschPeers = Effect.fn("mschPeers")(function* mschPeers() {
  const files = yield* RepositoryFiles;
  const own = findPackageJson(MSCH, import.meta.url);
  if (Option.isNone(own)) {
    return [];
  }
  const manifest = yield* readManifest(files.dirname(own.value));
  const dependencies = pipe(
    manifest,
    Option.map(({ dependencies: held }) => Rec.keys(held ?? {})),
    Option.getOrElse((): readonly string[] => []),
  );
  const found = yield* Effect.forEach(
    dependencies,
    (dependency) =>
      Effect.map(installedManifest(dependency, own.value), (installed) =>
        pipe(
          installed,
          Option.map((held) => requiredPeersOf(dependency, held)),
          Option.getOrElse((): readonly RequiredPeer[] => []),
        ),
      ),
    { concurrency: 1 },
  );
  return Arr.flatten(found);
});

/** @internal */
export const checkRemovedPeers = Effect.fn("checkRemovedPeers")(function* checkRemovedPeers(
  root: string,
) {
  const files = yield* RepositoryFiles;
  const manifest = yield* workspaceManifest(root);
  const overrides: Overrides = pipe(
    manifest,
    Option.flatMap((found) => Option.fromUndefinedOr(found.overrides)),
    Option.getOrElse((): Overrides => ({})),
  );
  if (!Arr.some(Rec.values(overrides), (value) => value === REMOVED)) {
    return [];
  }
  const file = files.join(root, WORKSPACE_FILE);
  const source = yield* files.readFile(file);
  const peers = yield* mschPeers();
  return removedPeerProblems(
    file,
    Option.getOrElse(source, () => ""),
    overrides,
    peers,
  );
});

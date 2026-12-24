import { run } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command } from "effect/cli";

import { manifest, updaterFeed, updaterKey } from "#/publish-updates/index.ts";
import type { Manifest } from "#/publish-updates/index.ts";

/** @hime5 desktop-shell.desktop-release-command.assets */
const ASSETS = "release-assets";

/** @hime5 desktop-shell.desktop-release-command.at-least-one */
const AT_LEAST_ONE = 1;

/** @hime5 desktop-shell.desktop-release-command.signature */
const SIGNATURE = ".sig";

/** @hime5 desktop-shell.desktop-release-command.bundle-kind */
type BundleKind = Readonly<{ extension: string; marked: (version: string) => string }>;

const between = (version: string): string => `_${version}_`;

const betweenInMsi = (version: string): string =>
  pipe(version, Str.replaceAll(/[+-]/gu, "."), between);

const betweenInRpm = (version: string): string =>
  `-${pipe(version, Str.replace("-", "~"), Str.replaceAll("-", "."))}-`;

/** @hime5 desktop-shell.desktop-release-command.bundle-kinds */
const KINDS: Readonly<Record<string, BundleKind>> = {
  appimage: { extension: ".AppImage", marked: between },
  deb: { extension: ".deb", marked: between },
  dmg: { extension: ".dmg", marked: between },
  msi: { extension: ".msi", marked: betweenInMsi },
  nsis: { extension: ".exe", marked: between },
  rpm: { extension: ".rpm", marked: betweenInRpm },
};

const kindOf = (kind: string): Effect.Effect<BundleKind> =>
  pipe(
    Rec.get(KINDS, kind),
    Option.match({
      onNone: () => Effect.die(`${kind} is not a Tauri bundle kind that ships one file`),
      onSome: Effect.succeed,
    }),
  );

/** @hime5 desktop-shell.desktop-release-command.asset */
type Asset = Readonly<{ file: string; name: string }>;

const shippedAs =
  (extension: string) =>
  (file: string): boolean =>
    Str.endsWith(extension)(file) || Str.endsWith(`${extension}${SIGNATURE}`)(file);

const assetsOf = (
  files: readonly string[],
  { name, version }: Manifest,
  { extension, marked }: BundleKind,
): readonly Asset[] => {
  const marker = marked(version);
  return pipe(
    files,
    Arr.filter(shippedAs(extension)),
    Arr.map((file) =>
      pipe(
        Str.indexOf(marker)(file),
        Option.map((index) => ({ file, name: `${name}${Str.slice(index)(file)}` })),
      ),
    ),
    Arr.getSomes,
  );
};

const bundled = Effect.fn(function* bundled(from: string, release: Manifest, kind: BundleKind) {
  const fileSystem = yield* FileSystem.FileSystem;
  const files = yield* fileSystem.readDirectory(from);
  const assets = assetsOf(files, release, kind);
  if (!Arr.isReadonlyArrayNonEmpty(assets)) {
    const found = Arr.join(files, ", ");
    return yield* Effect.die(
      `${from} has no ${kind.extension} of version ${release.version} (found: ${found})`,
    );
  }
  return assets;
});

const collectKind = Effect.fn(function* collectKind(
  bundle: string,
  kind: string,
  release: Manifest,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const bundleKind = yield* kindOf(kind);
  const from = path.join(bundle, kind);
  const assets = yield* bundled(from, release, bundleKind);
  const to = path.join(ASSETS, kind);
  yield* fileSystem.makeDirectory(to, { recursive: true });
  yield* Effect.forEach(
    assets,
    ({ file, name }) => fileSystem.copyFile(path.join(from, file), path.join(to, name)),
    { concurrency: 1, discard: true },
  );
});

/** @hime5 desktop-shell.desktop-release-command.bundle-collect-command */
const bundleCollectCommand = Command.make(
  "bundle-collect",
  { kinds: Argument.String("kind").pipe(Argument.atLeast(AT_LEAST_ONE)) },
  ({ kinds }) =>
    Effect.gen(function* collect() {
      const path = yield* Path.Path;
      const root = yield* run("git", ["rev-parse", "--show-toplevel"]);
      const bundle = path.join(root, "target", "release", "bundle");
      const shipped = yield* manifest;
      yield* Effect.forEach(kinds, (kind) => collectKind(bundle, kind, shipped), {
        concurrency: 1,
        discard: true,
      });
    }),
);

/**
 * @hime5 desktop-shell.desktop-release-command.command
 * @internal
 */
export const command = Command.make("desktop-release").pipe(
  Command.withSubcommands([
    bundleCollectCommand,
    Command.make("updater-feed", {}, () => updaterFeed),
    Command.make("updater-key", {}, () => updaterKey),
  ]),
);

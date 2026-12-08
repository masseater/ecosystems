import { runMain } from "@r_masseater/node-repo/node-main";
import { outputOf } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command } from "effect/cli";

import { updaterFeed, updaterKey } from "#/publish-updates/index.ts";

/** @hime5 desktop-shell.desktop-release-cli.assets Directory the release assets are collected into for upload. */
const ASSETS = "release-assets";

/** @hime5 desktop-shell.desktop-release-cli.at-least-one Minimum number of bundle kinds the collect command takes. */
const AT_LEAST_ONE = 1;

/** @hime5 desktop-shell.desktop-release-cli.separator Character after which a Tauri bundle file name carries its version and platform, kept when the file is renamed. */
const SEPARATOR = "_";

/** @hime5 desktop-shell.desktop-release-cli.signature Extension of the updater signature file Tauri writes beside each bundle. */
const SIGNATURE = ".sig";

const Manifest = Schema.Struct({ name: Schema.String });

/** @hime5 desktop-shell.desktop-release-cli.extensions File extension of each Tauri bundle kind that ships as a single file. */
const EXTENSIONS: Readonly<Record<string, string>> = {
  appimage: ".AppImage",
  deb: ".deb",
  dmg: ".dmg",
  msi: ".msi",
  nsis: ".exe",
  rpm: ".rpm",
};

const extensionOf = (kind: string): Effect.Effect<string> =>
  pipe(
    Rec.get(EXTENSIONS, kind),
    Option.match({
      onNone: () => Effect.die(`${kind} is not a Tauri bundle kind that ships one file`),
      onSome: Effect.succeed,
    }),
  );

const bundled = Effect.fn("collect.bundled")(function* bundled(from: string, extension: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const names = yield* fileSystem.readDirectory(from);
  const files = pipe(
    names,
    Arr.filter(
      (name) => Str.endsWith(extension)(name) || Str.endsWith(`${extension}${SIGNATURE}`)(name),
    ),
  );
  if (!Arr.isReadonlyArrayNonEmpty(files)) {
    return yield* Effect.die(`${from} has no ${extension}`);
  }
  return files;
});

const packageName = Effect.fn("collect.package")(function* packageName() {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString("package.json");
  const manifest = yield* Schema.decodeEffect(Schema.fromJsonString(Manifest))(text);
  return manifest.name;
});

const assetName = (name: string, file: string): string =>
  pipe(
    Str.indexOf(SEPARATOR)(file),
    Option.match({
      onNone: () => file,
      onSome: (index) => `${name}${Str.slice(index)(file)}`,
    }),
  );

const collectKind = Effect.fn("collect.kind")(function* collectKind(
  bundle: string,
  kind: string,
  name: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const extension = yield* extensionOf(kind);
  const from = path.join(bundle, kind);
  const files = yield* bundled(from, extension);
  const to = path.join(ASSETS, kind);
  yield* fileSystem.makeDirectory(to, { recursive: true });
  yield* Effect.forEach(
    files,
    (file) => fileSystem.copyFile(path.join(from, file), path.join(to, assetName(name, file))),
    { concurrency: 1, discard: true },
  );
});

/** @hime5 desktop-shell.desktop-release-cli.bundle-collect-command Subcommand that gathers the built bundles of the given kinds from the Rust target directory into the release assets. */
const bundleCollectCommand = Command.make(
  "bundle-collect",
  { kinds: Argument.String("kind").pipe(Argument.atLeast(AT_LEAST_ONE)) },
  ({ kinds }) =>
    Effect.gen(function* collect() {
      const path = yield* Path.Path;
      const root = yield* outputOf({ command: "git", args: ["rev-parse", "--show-toplevel"] });
      const bundle = path.join(root, "target", "release", "bundle");
      const name = yield* packageName();
      yield* Effect.forEach(kinds, (kind) => collectKind(bundle, kind, name), {
        concurrency: 1,
        discard: true,
      });
    }),
);

/** @hime5 desktop-shell.desktop-release-cli.release Release CLI of a desktop app, grouping bundle collection with the updater feed and key commands. */
const release = Command.make("desktop-release").pipe(
  Command.withSubcommands([
    bundleCollectCommand,
    Command.make("updater-feed", {}, () => updaterFeed),
    Command.make("updater-key", {}, () => updaterKey),
  ]),
);

release.pipe(Command.run({ version: "0.0.0" }), runMain("desktop-release"));

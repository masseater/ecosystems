import { outputOf, succeeds } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Config,
  DateTime,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { feedOf, manifest } from "#/publish-updates/manifest.ts";

/**
 * Folder the release job downloads built installers and their signatures into.
 * @hime5 desktop-shell.feed.assets-directory
 */
const ASSETS = "release-assets";

/**
 * Manifest file the Tauri updater fetches to learn the newest version.
 * @hime5 desktop-shell.feed.latest-file
 */
const LATEST = "latest.json";

/**
 * Extension of the signature file that sits beside each signed installer.
 * @hime5 desktop-shell.feed.signature-extension
 */
const SIGNATURE = ".sig";

/**
 * Offset from which an installer path is cut out of its signature file name.
 * @hime5 desktop-shell.feed.slice-start
 */
const START = 0;

/**
 * Installer file endings paired with the updater platform each one serves.
 * @hime5 desktop-shell.feed.targets
 */
const TARGETS: readonly (readonly [suffix: string, platform: string])[] = [
  ["_x64-setup.exe", "windows-x86_64"],
  ["_aarch64.app.tar.gz", "darwin-aarch64"],
  ["_amd64.AppImage", "linux-x86_64"],
];

/** Download address and signature of one platform's installer in the updater manifest. */
const Platform = Schema.Struct({ url: Schema.String, signature: Schema.String });

/** Shape of the updater manifest, encoded as the JSON text the Tauri updater reads. */
const LatestJson = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.String,
    notes: Schema.String,
    pub_date: Schema.String,
    platforms: Schema.Record(Schema.String, Platform),
  }),
);

/**
 * Finds which updater platform an installer serves from its file ending, if any.
 * @internal
 */
export const platformOf = (file: string): Option.Option<string> =>
  pipe(
    TARGETS,
    Arr.findFirst(([suffix]) => Str.endsWith(suffix)(file)),
    Option.map(([, platform]) => platform),
  );

/**
 * Lists the installers in the release assets that have a signature next to them.
 * @hime5 desktop-shell.feed.signed-installers
 */
const signed = Effect.gen(function* signed() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* fileSystem.readDirectory(ASSETS, { recursive: true });
  const signatures = pipe(files, Arr.filter(Str.endsWith(SIGNATURE)));
  return pipe(
    signatures,
    Arr.map((signature) => path.join(ASSETS, Str.slice(START, -SIGNATURE.length)(signature))),
  );
});

/**
 * Builds the manifest entry of one installer from its signature and download address, when its
 * platform is known.
 */
const entryOf = Effect.fn("updaterFeed.entryOf")(function* entryOf(file: string, download: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const signature = yield* fileSystem.readFileString(`${file}${SIGNATURE}`);
  return Option.map(
    platformOf(file),
    (platform) => [platform, { url: `${download}/${path.basename(file)}`, signature }] as const,
  );
});

/** Builds the updater manifest of a release, failing when no signed installer was found. */
const latestFor = Effect.fn("updaterFeed.latestFor")(function* latestFor(
  tag: string,
  version: string,
) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const download = `https://github.com/${repository}/releases/download/${tag}`;
  const files = yield* signed;
  const entries = yield* Effect.forEach(files, (file) => entryOf(file, download), {
    concurrency: 1,
  });
  const platforms = Rec.fromEntries(Arr.getSomes(entries));
  if (Rec.isEmptyRecord(platforms)) {
    return yield* Effect.die(`${ASSETS} has no signed installer`);
  }
  const now = yield* DateTime.now;
  return yield* Schema.encodeEffect(LatestJson)({
    version,
    notes: "",
    pub_date: DateTime.formatIso(now),
    platforms,
  });
});

/**
 * Creates the app's fixed feed release on first use so the updater always has one address to poll.
 */
const ensureFeed = Effect.fn("updaterFeed.ensureFeed")(function* ensureFeed(
  feed: string,
  title: string,
) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const sha = yield* Config.String("GITHUB_SHA");
  const view = ["release", "view", feed, "--repo", repository];
  if (yield* succeeds({ command: "gh", args: view })) {
    return;
  }
  yield* outputOf({
    command: "gh",
    args: [
      "release",
      "create",
      feed,
      "--repo",
      repository,
      "--target",
      sha,
      "--latest=false",
      "--title",
      title,
      "--notes",
      "",
    ],
  });
});

/** Writes the updater manifest of a release into the assets folder and returns its path. */
const writeLatest = Effect.fn("updaterFeed.writeLatest")(function* writeLatest(
  tag: string,
  version: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const latest = yield* latestFor(tag, version);
  const file = path.join(ASSETS, LATEST);
  yield* fileSystem.writeFileString(file, latest);
  return file;
});

/**
 * Release step that publishes the new updater manifest to the app's feed release, replacing the
 * previous one.
 * @internal
 * @hime5 desktop-shell.feed.updater-feed
 */
export const updaterFeed = Effect.gen(function* updaterFeed() {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const tag = yield* Config.String("RELEASE_TAG");
  const { name, version } = yield* manifest;
  const file = yield* writeLatest(tag, version);
  const feed = feedOf(name);
  yield* ensureFeed(feed, `${name} updates`);
  yield* outputOf({
    command: "gh",
    args: ["release", "upload", feed, file, "--repo", repository, "--clobber"],
  });
});

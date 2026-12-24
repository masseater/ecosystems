import { run } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Config,
  DateTime,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  Result,
  Schema,
  SemVer,
  String as Str,
  pipe,
} from "effect";

import { feedOf, manifest } from "#/publish-updates/manifest.ts";
import type { Manifest } from "#/publish-updates/manifest.ts";

/** @hime5 desktop-shell.feed.assets-directory */
const ASSETS = "release-assets";

/** @hime5 desktop-shell.feed.latest-file */
const LATEST = "latest.json";

/** @hime5 desktop-shell.feed.signature-extension */
const SIGNATURE = ".sig";

/** @hime5 desktop-shell.feed.slice-start */
const START = 0;

/** @hime5 desktop-shell.feed.targets */
const TARGETS: readonly (readonly [suffix: string, platforms: readonly string[]])[] = [
  ["_x64-setup.exe", ["windows-x86_64"]],
  ["_x86-setup.exe", ["windows-i686"]],
  ["_arm64-setup.exe", ["windows-aarch64"]],
  ["_aarch64.app.tar.gz", ["darwin-aarch64"]],
  ["_x64.app.tar.gz", ["darwin-x86_64"]],
  ["_universal.app.tar.gz", ["darwin-aarch64", "darwin-x86_64"]],
  ["_amd64.AppImage", ["linux-x86_64"]],
  ["_i386.AppImage", ["linux-i686"]],
  ["_aarch64.AppImage", ["linux-aarch64"]],
  ["_armhf.AppImage", ["linux-armv7"]],
];

/** @hime5 desktop-shell.publish-updates.platform-schema */
const Platform = Schema.Struct({ url: Schema.String, signature: Schema.String });

/** @hime5 desktop-shell.publish-updates.latest-json-schema */
const LatestJson = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.String,
    notes: Schema.String,
    pub_date: Schema.String,
    platforms: Schema.Record(Schema.String, Platform),
  }),
);

/** @internal */
export const platformsOf = (file: string): readonly string[] =>
  pipe(
    TARGETS,
    Arr.filter(([suffix]) => Str.endsWith(suffix)(file)),
    Arr.flatMap(([, platforms]) => platforms),
  );

/** @hime5 desktop-shell.feed.signed-installers */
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

const entriesOf = Effect.fn(function* entriesOf(file: string, download: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const signature = yield* fileSystem.readFileString(`${file}${SIGNATURE}`);
  const platforms = platformsOf(file);
  if (Arr.isReadonlyArrayEmpty(platforms)) {
    yield* Effect.logWarning(
      `${file} is signed but left out of the feed: its ending names no platform`,
    );
  }
  return pipe(
    platforms,
    Arr.map(
      (platform) => [platform, { url: `${download}/${path.basename(file)}`, signature }] as const,
    ),
  );
});

const latestFor = Effect.fn(function* latestFor(tag: string, version: string) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const download = `https://github.com/${repository}/releases/download/${tag}`;
  const files = yield* signed;
  const entries = yield* Effect.forEach(files, (file) => entriesOf(file, download), {
    concurrency: 1,
  });
  const platforms = Rec.fromEntries(Arr.flatten(entries));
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

const ensureFeed = Effect.fn(function* ensureFeed(feed: string, title: string) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const sha = yield* Config.String("GITHUB_SHA");
  yield* run("gh", ["release", "view", feed, "--repo", repository]).pipe(
    Effect.catchTag("CommandFailed", () =>
      run("gh", [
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
      ]),
    ),
  );
});

const writeLatest = Effect.fn(function* writeLatest(tag: string, version: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const latest = yield* latestFor(tag, version);
  const file = path.join(ASSETS, LATEST);
  yield* fileSystem.writeFileString(file, latest);
  return file;
});

const offered = Effect.fn(function* offered(feed: string) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const text = yield* run("gh", [
    "release",
    "download",
    feed,
    "--repo",
    repository,
    "--pattern",
    LATEST,
    "--output",
    "-",
  ]);
  const { version } = yield* Schema.decodeEffect(LatestJson)(text);
  return version;
});

const parsed = (version: string): Option.Option<SemVer.SemVer> =>
  Result.getSuccess(SemVer.parse(version));

const isNewer = (one: string, other: string): boolean =>
  pipe(
    Option.all([parsed(one), parsed(other)]),
    Option.exists(([first, second]) => SemVer.isGreaterThan(first, second)),
  );

const upload = Effect.fn(function* upload(feed: string, { name, version }: Manifest) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const tag = yield* Config.String("RELEASE_TAG");
  const file = yield* writeLatest(tag, version);
  yield* ensureFeed(feed, `${name} updates`);
  yield* run("gh", ["release", "upload", feed, file, "--repo", repository, "--clobber"]);
});

/**
 * @hime5 desktop-shell.feed.updater-feed
 * @internal
 */
export const updaterFeed = Effect.gen(function* updaterFeed() {
  const release = yield* manifest;
  const feed = feedOf(release.name);
  const before = yield* offered(feed).pipe(Effect.option);
  if (Option.exists(before, (version) => isNewer(version, release.version))) {
    yield* Effect.log(`${feed} already offers a newer version than ${release.version}; it stays`);
    return;
  }
  yield* upload(feed, release);
});

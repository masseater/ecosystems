import { homedir } from "node:os";

import { layerPosix as nodePath } from "@effect/platform-node-shared/NodePath";
import { it } from "@effect/vitest";
import { baseName, parent } from "@r_masseater/quinvaro";
import { Array as Arr, ConfigProvider, Effect, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

/** @hime5 node-repo.test.local-state.place.longest-file-name */
const LONGEST_FILE_NAME = 200;

const placeWith = (
  env: Readonly<Record<string, string>>,
  place: Place,
  extension = "",
): Effect.Effect<string> =>
  placeOf(place, extension).pipe(
    Effect.provide([nodePath]),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env })),
  );

it.effect("what an owner keeps is under XDG_CACHE_HOME when it is set", () =>
  Effect.gen(function* underCacheHome() {
    const place = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { owner: "plamo-ja", name: "runtime" },
    );

    expect(place).toBe("/cache/plamo-ja/runtime");
  }),
);

it.effect("it is under the user's .cache when XDG_CACHE_HOME is unset or empty", () =>
  Effect.gen(function* underHome() {
    const unset = yield* placeWith({}, { owner: "tool", name: "state" });
    const empty = yield* placeWith({ XDG_CACHE_HOME: "" }, { owner: "tool", name: "state" });

    expect(unset).toBe(`${homedir()}/.cache/tool/state`);
    expect(empty).toBe(unset);
  }),
);

it.effect("characters a file name cannot hold become a hyphen, and the name stays its own", () =>
  Effect.gen(function* safeName() {
    const place = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { owner: "@scope/tool", name: "/home/me/a b.ts" },
    );

    expect(place).toMatch(/^\/cache\/@scope-tool-[\da-f]{12}\/home-me-a-b-[\da-f]{12}\.ts$/u);
  }),
);

/** @hime5 node-repo.test.local-state.place.long-name */
const LONG_NAME = Str.repeat(LONGEST_FILE_NAME)("ab");

/** @hime5 node-repo.test.local-state.place.different-names */
const DIFFERENT_NAMES = [
  "a-b",
  "a/b",
  "a b",
  "辞書",
  "単語",
  "",
  ".",
  "..",
  LONG_NAME,
  `b${LONG_NAME}`,
  `${LONG_NAME}b`,
];

it.effect("different names never share a place, and none leaves its owner's directory", () =>
  Effect.gen(function* apart() {
    const places = yield* Effect.forEach(
      DIFFERENT_NAMES,
      (name) => placeWith({ XDG_CACHE_HOME: "/cache" }, { owner: "tool", name }),
      { concurrency: 1 },
    );
    const directories = pipe(
      places,
      Arr.map((place) => parent(place)),
      Arr.dedupe,
    );
    const lengths = pipe(
      places,
      Arr.map((place) => baseName(place).length),
      Arr.filter((length) => length > LONGEST_FILE_NAME),
    );

    expect(Arr.dedupe(places)).toHaveLength(DIFFERENT_NAMES.length);
    expect(directories).toStrictEqual(["/cache/tool"]);
    expect(lengths).toStrictEqual([]);
  }),
);

it.effect("a caller that owns a directory keeps it there", () =>
  Effect.gen(function* inDirectory() {
    const place = yield* placeWith({}, { in: "/work/.state", name: "lock" });

    expect(place).toBe("/work/.state/lock");
  }),
);

it.effect("ordinary names keep their places", () =>
  Effect.gen(function* ordinary() {
    const places = yield* Effect.forEach(
      ["state", "install", "models/foo"],
      (name) => placeWith({ XDG_CACHE_HOME: "/cache" }, { owner: "tool", name }),
      { concurrency: 1 },
    );

    expect(places).toStrictEqual([
      "/cache/tool/state",
      "/cache/tool/install",
      "/cache/tool/models-foo-d8f00ea3cea1",
    ]);
  }),
);

it.effect("a safe name shaped like a generated name gets its own mark", () =>
  Effect.gen(function* marked() {
    const places = yield* Effect.forEach(
      ["a/b.ts", "a-b-868d928140a1.ts"],
      (name) => placeWith({ XDG_CACHE_HOME: "/cache" }, { owner: "tool", name }),
      { concurrency: 1 },
    );

    expect(places).toStrictEqual([
      "/cache/tool/a-b-868d928140a1.ts",
      "/cache/tool/a-b-868d928140a1-c12ac176603c.ts",
    ]);
  }),
);

it.effect("names ending in an internal extension get a mark", () =>
  Effect.gen(function* internal() {
    const places = yield* Effect.forEach(
      ["state.db", "install.lock", "state.log", "state.filling"],
      (name) => placeWith({ XDG_CACHE_HOME: "/cache" }, { owner: "tool", name }),
      { concurrency: 1 },
    );

    expect(places).toStrictEqual([
      "/cache/tool/state-5a2f813f019b.db",
      "/cache/tool/install-ef03a057924c.lock",
      "/cache/tool/state-e665c55ba1ac.log",
      "/cache/tool/state-7fc06b9520ee.filling",
    ]);
  }),
);

/** @hime5 node-repo.test.local-state.place.long-stem-repeats */
const LONG_STEM_REPEATS = 88;

it.effect("localStore names keep their places", () =>
  Effect.gen(function* storedPlaces() {
    const places = yield* Effect.forEach(
      ["state", "models/foo", "state.db"],
      (name) => placeWith({ XDG_CACHE_HOME: "/cache" }, { owner: "tool", name }, ".db"),
      { concurrency: 1 },
    );
    const long = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { in: "/work/.state", name: LONG_NAME },
      ".db",
    );

    expect([...places, long]).toStrictEqual([
      "/cache/tool/state.db",
      "/cache/tool/models-foo-a785da8ef796.db",
      "/cache/tool/state.db.db",
      `/work/.state/b${Str.repeat(LONG_STEM_REPEATS)("ab")}-f012db3fde6a.db`,
    ]);
  }),
);

it.effect("once and leaveRunning names keep their places", () =>
  Effect.gen(function* claimedPlaces() {
    const claimed = yield* Effect.forEach(
      ["install", "a/b"],
      (name) => placeWith({ XDG_CACHE_HOME: "/cache" }, { owner: "tool", name }, ".lock"),
      { concurrency: 1 },
    );
    const log = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { owner: "node-repo", name: "/work/scripts/index.mts" },
      ".log",
    );

    expect([...claimed, log]).toStrictEqual([
      "/cache/tool/install.lock",
      "/cache/tool/a-b-5d0df1e26e22.lock",
      "/cache/node-repo/work-scripts-index.mts-fd4a3a69faf0.log",
    ]);
  }),
);

it.effect("an internal extension and a name ending in it keep different places", () =>
  Effect.gen(function* collision() {
    const stored = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { in: "/work", name: "a/b" },
      ".db",
    );
    const directory = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { in: "/work", name: "a/b.db" },
    );
    const markedStore = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { in: "/work", name: "foo-0123456789ab" },
      ".db",
    );
    const markedDirectory = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { in: "/work", name: "foo-0123456789ab.db" },
    );
    const markedWithExtension = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { in: "/work", name: "a-b-868d928140a1.ts" },
      ".db",
    );

    expect({ stored, directory, markedStore, markedDirectory, markedWithExtension }).toStrictEqual({
      stored: "/work/a-b-e5507ea08c0d.db",
      directory: "/work/a-b-e0851543bc27.db",
      markedStore: "/work/foo-0123456789ab-f9fc554c0479.db",
      markedDirectory: "/work/foo-0123456789ab-87c71691c5b1.db",
      markedWithExtension: "/work/a-b-868d928140a1.ts.db",
    });
  }),
);

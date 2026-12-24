import { homedir } from "node:os";

import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { it } from "@effect/vitest";
import { baseName, parent } from "@r_masseater/quinvaro";
import { Array as Arr, ConfigProvider, Effect, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

/** @hime5 node-repo.test.local-state.place.longest-file-name */
const LONGEST_FILE_NAME = 200;

const placeWith = (env: Readonly<Record<string, string>>, place: Place): Effect.Effect<string> =>
  placeOf(place).pipe(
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

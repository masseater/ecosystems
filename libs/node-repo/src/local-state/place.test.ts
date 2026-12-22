import { homedir } from "node:os";

import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { expect } from "vite-plus/test";

import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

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

it.effect("characters a file name cannot hold become a hyphen", () =>
  Effect.gen(function* safeName() {
    const place = yield* placeWith(
      { XDG_CACHE_HOME: "/cache" },
      { owner: "@scope/tool", name: "/home/me/a b.ts" },
    );

    expect(place).toBe("/cache/@scope-tool/home-me-a-b.ts");
  }),
);

it.effect("a caller that owns a directory keeps it there", () =>
  Effect.gen(function* inDirectory() {
    const place = yield* placeWith({}, { in: "/work/.state", name: "lock" });

    expect(place).toBe("/work/.state/lock");
  }),
);

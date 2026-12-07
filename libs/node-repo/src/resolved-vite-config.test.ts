import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vite-plus/test";

import { resolvedViteConfig } from "./resolved-vite-config.ts";

/**
 * Path of the package's own Vite config, resolved twice to check that callers share one cached
 * result.
 * @hime5 node-repo.test.resolved-vite-config.config
 */
const CONFIG = new URL("../vite.config.ts", import.meta.url).pathname;

it.effect("resolves a vite.config.ts once and hands every caller the same result", () =>
  Effect.gen(function* resolvesOnce() {
    const first = yield* Effect.promise(() => resolvedViteConfig(CONFIG));
    const second = yield* Effect.promise(() => resolvedViteConfig(CONFIG));

    expect(second).toBe(first);
  }),
);

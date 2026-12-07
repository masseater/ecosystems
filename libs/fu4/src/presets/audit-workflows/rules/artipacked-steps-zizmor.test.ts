import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, ManagedRuntime, Path, Schema, pipe } from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import {
  FIXTURE,
  Recorded,
  verdictOf,
} from "#/presets/audit-workflows/zizmor-units.test.support.ts";
import type { Outcome, Units } from "#/presets/audit-workflows/zizmor-units.test.support.ts";

import { splitPatterns } from "./artipacked-steps.ts";

/** One recorded zizmor unit test of the given kind. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/**
 * Runs one recorded upload path case through the pattern splitter and pairs the result with what
 * zizmor expects.
 */
const split = (found: Case<"splitPatterns">): Outcome => ({
  id: found.id,
  want: found.output,
  have: splitPatterns(found.input),
});

/**
 * Directory of the audit-workflows preset, which the recorded zizmor fixture path is relative to.
 * @hime5 fu4.test.artipacked-steps-zizmor.preset-directory
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(path.dirname(file));
});

/**
 * Runtime providing the Node file system and path services to the test, disposed after all tests.
 * @hime5 fu4.test.artipacked-steps-zizmor.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for upload path patterns", () =>
  Effect.gen(function* matchesZizmorPatterns() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(pipe(units.splitPatterns, Arr.map(split)));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

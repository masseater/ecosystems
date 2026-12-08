import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, ManagedRuntime, Path, Schema, pipe } from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import {
  FIXTURE,
  Recorded,
  verdictOf,
} from "#/presets/audit-workflows/zizmor-units.test.support.ts";
import type { Outcome, Units } from "#/presets/audit-workflows/zizmor-units.test.support.ts";

import { endpointsOf } from "./endpoints.ts";

/** One recorded zizmor unit test case of a given kind. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/** Compares the API endpoint zizmor expects for a GitHub host with the one the port derives. */
const host = (found: Case<"githubHost">): Outcome => ({
  id: found.id,
  want: found.api,
  have: endpointsOf(found.host).api,
});

/**
 * Directory of the audit-workflows preset, where the recorded zizmor fixture is looked up.
 * @hime5 fu4.test.endpoints-zizmor.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(path.dirname(file));
});

/**
 * Node runtime the zizmor conformance test reads its fixture with.
 * @hime5 fu4.test.endpoints-zizmor.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for GitHub hosts", () =>
  Effect.gen(function* matchesZizmorHosts() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(pipe(units.githubHost, Arr.map(host)));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

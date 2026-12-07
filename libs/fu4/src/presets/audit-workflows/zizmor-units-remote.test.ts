import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Schema,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { bestTag } from "./github-refs.ts";
import { FIXTURE, Recorded, verdictOf } from "./zizmor-units.test.support.ts";
import type { Outcome, Units } from "./zizmor-units.test.support.ts";

/** One recorded zizmor unit test case of the given kind. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/** Turns a recorded name and commit pair into a git tag. */
const tagOf = ([name, commit]: readonly [string, string]): { name: string; commit: string } => ({
  name,
  commit,
});

/** Compares the tag fu4 picks for a commit with the one zizmor recorded. */
const tag = (found: Case<"bestTag">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(
    found.tags,
    Arr.map(tagOf),
    bestTag(Option.fromNullishOr(found.subpath))(found.commit),
    Option.map((best) => best.name),
    Option.getOrNull,
  ),
});

/** Compares every recorded tag selection case. */
const outcomesOf = (units: Units): readonly Outcome[] => [...pipe(units.bestTag, Arr.map(tag))];

/**
 * Directory of the test file, where the recorded zizmor unit fixture lives.
 * @hime5 fu4.test.zizmor-units-remote.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Node runtime the tag selection comparisons run on.
 * @hime5 fu4.test.zizmor-units-remote.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for tags", () =>
  Effect.gen(function* matchesZizmorRemote() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(outcomesOf(units));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

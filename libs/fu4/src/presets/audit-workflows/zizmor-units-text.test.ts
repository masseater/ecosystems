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

import { asBare, envIsStatic, extractAllFenced, extractFenced } from "./expressions.ts";
import type { FencedAt } from "./expressions.ts";
import { normalizeShell } from "./shell.ts";
import {
  commentVersionOf,
  isAtLeast,
  isBefore,
  parseVersion,
  ratchetVersionOf,
} from "./version.ts";
import type { Version } from "./version.ts";
import { FIXTURE, Recorded, contextOf, verdictOf } from "./zizmor-units.test.support.ts";
import type { Outcome, Units } from "./zizmor-units.test.support.ts";

/** One recorded zizmor unit test case of a given kind. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/** Shapes a found fenced expression like zizmor's recorded output. */
const fencedJson = ({ expr, start, end }: FencedAt): unknown => ({ raw: expr.raw, start, end });

/** Shapes a parsed version like zizmor's recorded output. */
const versionJson = (version: Version): unknown => ({
  major: version.major,
  minor: version.minor,
  patch: version.patch,
});

/** Names how two versions compare, using Rust's Ordering variant names. */
const orderingOf = (lhs: Version, rhs: Version): string => {
  if (isBefore(rhs)(lhs)) {
    return "Less";
  }
  if (isAtLeast(lhs)(rhs)) {
    return "Equal";
  }
  return "Greater";
};

/** Compares single fenced-expression extraction against zizmor's expected result. */
const fenced = (found: Case<"extractFenced">): Outcome => ({
  id: found.id,
  want: { bare: found.bare, raw: found.raw, start: found.start, end: found.end },
  have: pipe(
    extractFenced(found.text)(found.offset),
    Option.map(({ expr, start, end }) => ({ bare: asBare(expr), raw: expr.raw, start, end })),
    Option.getOrNull,
  ),
});

/** Compares extraction of every fenced expression against zizmor's expected list. */
const allFenced = (found: Case<"extractAllFenced">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(extractAllFenced(found.text), Arr.map(fencedJson)),
});

/** Compares shell name normalization against zizmor's expected output. */
const shell = (found: Case<"normalizeShell">): Outcome => ({
  id: found.id,
  want: found.output,
  have: normalizeShell(found.input),
});

/** Compares the static-environment verdict against zizmor's expected result. */
const staticEnv = (found: Case<"envIsStatic">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(
    contextOf(found.context),
    Option.map((context) => envIsStatic(context)([])),
    Option.getOrNull,
  ),
});

/** Compares a version captured from a comment against zizmor's expected capture. */
const captured =
  (capture: (raw: string) => Option.Option<string>) =>
  (found: Case<"versionComment">): Outcome => ({
    id: found.id,
    want: found.capture,
    have: Option.getOrNull(capture(found.comment)),
  });

/** Compares version parsing against zizmor's expected components. */
const parsed = (found: Case<"versionParse">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(parseVersion(found.input), Option.map(versionJson), Option.getOrNull),
});

/** Compares version ordering against zizmor's expected ordering. */
const compared = (found: Case<"versionCompare">): Outcome => ({
  id: found.id,
  want: found.ordering,
  have: pipe(
    Option.all([parseVersion(found.lhs), parseVersion(found.rhs)]),
    Option.map(([lhs, rhs]) => orderingOf(lhs, rhs)),
    Option.getOrNull,
  ),
});

/** Runs every recorded zizmor text unit case and collects its outcome. */
const outcomesOf = (units: Units): readonly Outcome[] => [
  ...pipe(units.extractFenced, Arr.map(fenced)),
  ...pipe(units.extractAllFenced, Arr.map(allFenced)),
  ...pipe(units.normalizeShell, Arr.map(shell)),
  ...pipe(units.envIsStatic, Arr.map(staticEnv)),
  ...pipe(units.versionComment, Arr.map(captured(commentVersionOf))),
  ...pipe(units.ratchetComment, Arr.map(captured(ratchetVersionOf))),
  ...pipe(units.versionParse, Arr.map(parsed)),
  ...pipe(units.versionCompare, Arr.map(compared)),
];

/**
 * Directory of the test file, where the recorded zizmor fixture lives.
 * @hime5 fu4.test.zizmor-units-text.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Node runtime the test runs its Effect programs on and disposes after all tests.
 * @hime5 fu4.test.zizmor-units-text.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for fenced expressions, shells and versions", () =>
  Effect.gen(function* matchesZizmorText() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(outcomesOf(units));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

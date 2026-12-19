import { layer as fixtureLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { assertTrue, deepStrictEqual } from "@effect/vitest/utils";
import { toJson } from "@r_masseater/node-repo/text";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  PlatformError,
  Record as Rec,
  pipe,
} from "effect";
import type { Scope } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { fallowCheck } from "./fallow-check.ts";

/** @hime5 vite-plus-adopt.test.fallow-check.fixture-services */
type FixtureServices =
  | ChildProcessSpawner.ChildProcessSpawner
  | FileSystem.FileSystem
  | Path.Path
  | Scope.Scope;

const directoryWith = (
  files: Readonly<Record<string, string>>,
): Effect.Effect<string, never, FixtureServices> =>
  Effect.gen(function* directory() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const root = yield* fs
      .makeTempDirectoryScoped({ prefix: "vite-plus-adopt-" })
      .pipe(Effect.orDie);
    yield* Effect.forEach(
      Rec.toEntries(files),
      ([file, source]) => {
        const target = path.join(root, file);
        return fs
          .makeDirectory(path.dirname(target), { recursive: true })
          .pipe(Effect.andThen(fs.writeFileString(target, source)));
      },
      { concurrency: 1 },
    ).pipe(Effect.orDie);
    yield* spawner
      .exitCode(ChildProcess.make("git", ["init", "-q"], { cwd: root }))
      .pipe(Effect.orDie);
    return root;
  });

/** @hime5 vite-plus-adopt.test.fallow-check.project */
const PROJECT = {
  "package.json": toJson({ name: "fixture", type: "module", main: "src/index.ts" }),
  "src/index.ts": "export const used = 1;\n",
  "src/orphan.ts": "export const orphan = 2;\n",
};

/** @hime5 vite-plus-adopt.test.fallow-check.reports-each-finding */
const reportsEachFindingByRuleAndFile = Effect.gen(function* reportsEachFindingByRuleAndFile() {
  const root = yield* directoryWith(PROJECT);
  const report = yield* fallowCheck({ root, config: { fallow: {} }, range: "HEAD" });
  const found = Option.getOrThrow(report);
  assertTrue(!found.valid);
  deepStrictEqual(
    pipe(
      found.findings,
      Arr.filter(({ rule }) => rule === "fallow/unused-file"),
      Arr.map(({ file }) => file),
      Arr.dedupe,
    ),
    ["src/orphan.ts"],
  );
});

/** @hime5 vite-plus-adopt.test.fallow-check.passes-when-clean */
const passesWhenFallowExitsCleanly = Effect.gen(function* passesWhenFallowExitsCleanly() {
  const root = yield* directoryWith({
    "package.json": PROJECT["package.json"],
    "src/index.ts": PROJECT["src/index.ts"],
  });
  const report = yield* fallowCheck({ root, config: { fallow: {} }, range: "HEAD" });
  deepStrictEqual(Option.getOrThrow(report), { valid: true, findings: [] });
});

/** @hime5 vite-plus-adopt.test.fallow-check.missing-spawner */
const MissingSpawner = Layer.succeed(
  ChildProcessSpawner.ChildProcessSpawner,
  ChildProcessSpawner.make(() =>
    Effect.fail(
      PlatformError.systemError({ _tag: "NotFound", module: "ChildProcess", method: "spawn" }),
    ),
  ),
);

/** @hime5 vite-plus-adopt.test.fallow-check.reports-missing-fallow */
const reportsMissingFallow = Effect.gen(function* reportsMissingFallow() {
  const root = yield* directoryWith(PROJECT);
  const report = yield* fallowCheck({ root, config: { fallow: {} }, range: "HEAD" }).pipe(
    Effect.provide(MissingSpawner),
  );
  deepStrictEqual(
    pipe(
      Option.getOrThrow(report).findings,
      Arr.map(({ rule, file }) => ({ rule, file })),
    ),
    [{ rule: "not-installed", file: "package.json" }],
  );
});

layer(fixtureLayer)("fallowCheck", (it) => {
  it.effect(
    "reports each fallow finding with its rule and file",
    () => reportsEachFindingByRuleAndFile,
  );

  it.effect("passes when fallow exits cleanly", () => passesWhenFallowExitsCleanly);

  it.effect("reports a missing fallow as a finding", () => reportsMissingFallow);
});

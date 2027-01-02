import { layer } from "@effect/vitest";
import { Array as Arr, Clock, Effect, Option, Ref, Schema, pipe } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vite-plus/test";

import { openWorkspace } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { FixtureFiles, fixtureLayer, gitRepositoryWith } from "#/repository-fixtures.ts";

import { withRecordedProject } from "./project-inputs.ts";
import { cachedResults } from "./result-cache.ts";

/** @hime5 repo-kit.test.project-inputs-wildcard.clock-advance */
const CLOCK_ADVANCE = 60_000;

type ActiveTestClock = Effect.Success<ReturnType<typeof TestClock.make>>;

type Workspace = Effect.Success<ReturnType<typeof openWorkspace>>;

/** @hime5 repo-kit.test.project-inputs-wildcard.recorded-run */
interface RecordedRun {
  readonly clock: ActiveTestClock;
  readonly workspace: Workspace;
  readonly root: string;
  readonly config: string;
}

const wildcardProject = Effect.fn(function* wildcardProject(
  include: Option.Option<readonly string[]>,
) {
  const files = yield* RepositoryFiles;
  const compilerOptions =
    '"compilerOptions":{"strict":true,"module":"nodenext","target":"esnext","noEmit":true}';
  const config = Option.match(include, {
    onNone: () => `{${compilerOptions}}`,
    onSome: (specs) =>
      `{${compilerOptions},"include":[${pipe(
        specs,
        Arr.map((spec) => `"${spec}"`),
        Arr.join(","),
      )}]}`,
  });
  const root = yield* gitRepositoryWith({
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    ".gitignore": "node_modules\n",
    "node_modules/.modules.yaml": "layoutVersion: 5\n",
    "package.json": '{"name":"root","private":true}\n',
    "tsconfig.json": config,
    "src/main.ts": "export const main = 1;\n",
    "src/.keep": "",
    "src/nested/.keep": "",
    "src/v1.0/.keep": "",
    "extra/.keep": "",
  });
  const clock = yield* TestClock.make();
  const now = yield* Clock.currentTimeMillis;
  yield* clock.setTime(now + CLOCK_ADVANCE);
  const workspace = yield* openWorkspace(root, "@marker");
  const configPath = files.join(root, "tsconfig.json");
  return { root, workspace, run: { clock, workspace, root, config: configPath } };
});

const recordedUnit = Effect.fn(function* recordedUnit(workspace: Workspace, unit: string) {
  const recorded = yield* withRecordedProject(workspace)(unit)(() => Effect.succeed("ok"));
  return [
    unit,
    { result: Option.getOrElse(recorded.value, () => "none"), inputs: recorded.inputs },
  ] as const;
});

const recordedSingle = Effect.fn(function* recordedSingle(run: RecordedRun) {
  const computed = yield* Ref.make<readonly string[]>([]);
  yield* cachedResults({
    root: run.root,
    tool: "wildcards",
    salt: ["wild"],
    codec: Schema.String,
  })([run.config], (missing) =>
    Ref.set(computed, missing).pipe(
      Effect.andThen(
        Effect.forEach(missing, (unit) => recordedUnit(run.workspace, unit), {
          concurrency: 1,
        }),
      ),
      Effect.map((entries) => new Map(entries)),
    ),
  ).pipe(Effect.provideService(Clock.Clock, run.clock));
  return yield* Ref.get(computed);
});

const recomputesAfterAddAndRemove = Effect.fn(function* recomputesAfterAddAndRemove(
  include: Option.Option<readonly string[]>,
  addedName: string,
) {
  const files = yield* RepositoryFiles;
  const fixtures = yield* FixtureFiles;
  const { root, run } = yield* wildcardProject(include);
  const first = yield* recordedSingle(run);
  yield* fixtures.writeFile(files.join(root, addedName), "export const added = 2;\n");
  const second = yield* recordedSingle(run);
  yield* files.removeFile(files.join(root, addedName));
  const third = yield* recordedSingle(run);

  expect({ first, second, third }).toStrictEqual({
    first: [run.config],
    second: [run.config],
    third: [run.config],
  });
});

const keepsCacheAfterAdd = Effect.fn(function* keepsCacheAfterAdd(
  include: Option.Option<readonly string[]>,
  addedName: string,
) {
  const files = yield* RepositoryFiles;
  const fixtures = yield* FixtureFiles;
  const { root, run } = yield* wildcardProject(include);
  const first = yield* recordedSingle(run);
  yield* fixtures.writeFile(files.join(root, addedName), "export const added = 2;\n");
  const second = yield* recordedSingle(run);

  expect({ first, second }).toStrictEqual({ first: [run.config], second: [] });
});

/** @hime5 repo-kit.results.project-inputs-wildcard-boundary-test.recomputes-after-missing-path-becomes-file */
const recomputesAfterMissingPathBecomesFile = Effect.gen(
  function* recomputesAfterMissingPathBecomesFile() {
    const files = yield* RepositoryFiles;
    const fixtures = yield* FixtureFiles;
    const { root, run } = yield* wildcardProject(Option.some(["src/later"]));
    const first = yield* recordedSingle(run);
    yield* fixtures.writeFile(files.join(root, "src/later"), "export const added = 2;\n");
    const second = yield* recordedSingle(run);

    expect({ first, second }).toStrictEqual({
      first: [run.config],
      second: [run.config],
    });
  },
);

/** @hime5 repo-kit.results.project-inputs-wildcard-boundary-test.recomputes-after-missing-path-becomes-directory */
const recomputesAfterMissingPathBecomesDirectory = Effect.gen(
  function* recomputesAfterMissingPathBecomesDirectory() {
    const files = yield* RepositoryFiles;
    const fixtures = yield* FixtureFiles;
    const { root, run } = yield* wildcardProject(Option.some(["src/later.v1"]));
    const first = yield* recordedSingle(run);
    yield* fixtures.writeFile(files.join(root, "src/later.v1/nested/.keep"), "");
    const second = yield* recordedSingle(run);
    yield* fixtures.writeFile(
      files.join(root, "src/later.v1/nested/added.ts"),
      "export const added = 2;\n",
    );
    const third = yield* recordedSingle(run);

    expect({ first, second, third }).toStrictEqual({
      first: [run.config],
      second: [run.config],
      third: [run.config],
    });
  },
);

/** @hime5 repo-kit.results.project-inputs-wildcard-boundary-test.drops-inputs-when-include-directory-changes-while-computing */
const dropsInputsWhenIncludeDirectoryChangesWhileComputing = Effect.gen(
  function* dropsInputsWhenIncludeDirectoryChangesWhileComputing() {
    const files = yield* RepositoryFiles;
    const fixtures = yield* FixtureFiles;
    const { root, run } = yield* wildcardProject(Option.some(["src/main.ts", "extra/*.ts"]));
    const recorded = yield* withRecordedProject(run.workspace)(run.config)(() =>
      fixtures
        .writeFile(files.join(root, "extra/late.ts"), "export const late = 1;\n")
        .pipe(Effect.as("ok")),
    );

    expect(recorded.inputs).toStrictEqual(Option.none());
  },
);

layer(fixtureLayer, { excludeTestServices: true })("wildcard recorded projects", (it) => {
  it.effect("reads again after adding and removing a file under a recursive include", () =>
    recomputesAfterAddAndRemove(Option.some(["src/**/*.ts"]), "src/nested/added.ts").pipe(
      Effect.scoped,
    ),
  );

  it.effect("reads again after adding and removing a file under a single-segment include", () =>
    recomputesAfterAddAndRemove(Option.some(["src/*.ts"]), "src/added.ts").pipe(Effect.scoped),
  );

  it.effect("reads again after adding and removing a file under the default include", () =>
    recomputesAfterAddAndRemove(Option.none(), "src/added.ts").pipe(Effect.scoped),
  );

  it.effect(
    "reads again after adding a file under a recursive include in an existing directory",
    () =>
      recomputesAfterAddAndRemove(Option.some(["src/**"]), "src/nested/added.ts").pipe(
        Effect.scoped,
      ),
  );

  it.effect("reads again after adding a file under a dotted directory include", () =>
    recomputesAfterAddAndRemove(Option.some(["src/v1.0"]), "src/v1.0/added.ts").pipe(Effect.scoped),
  );

  it.effect(
    "keeps the cache when a file is added under a single-segment include's subdirectory",
    () => keepsCacheAfterAdd(Option.some(["src/*.ts"]), "src/nested/added.ts").pipe(Effect.scoped),
  );

  it.effect("reads again after a missing include path becomes a file", () =>
    recomputesAfterMissingPathBecomesFile.pipe(Effect.scoped),
  );

  it.effect("reads again after a missing include path becomes a directory and gains a file", () =>
    recomputesAfterMissingPathBecomesDirectory.pipe(Effect.scoped),
  );

  it.effect("drops the inputs when the listed include directory changes while computing", () =>
    dropsInputsWhenIncludeDirectoryChangesWhileComputing.pipe(Effect.scoped),
  );
});

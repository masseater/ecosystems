import { layer } from "@effect/vitest";
import { Array as Arr, Clock, Effect, Option, Ref, Schema, pipe } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vite-plus/test";

import { openWorkspace } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer, gitRepositoryWith } from "#/repository-fixtures.ts";

import { withRecordedProject } from "./project-inputs.ts";
import { cachedResults } from "./result-cache.ts";

/** @hime5 repo-kit.test.project-inputs-extends.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.project-inputs-extends.tool */
const TOOL = "extends";

/** @hime5 repo-kit.test.project-inputs-extends.salt */
const SALT = "first";

/** @hime5 repo-kit.test.project-inputs-extends.no-project */
const NO_PROJECT = "none";

/** @hime5 repo-kit.test.project-inputs-extends.clock-advance */
const CLOCK_ADVANCE = 60_000;

const packageExtendsProject = Effect.fn(function* packageExtendsProject() {
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    ".gitignore": "node_modules\n",
    "node_modules/.modules.yaml": "layoutVersion: 5\n",
    "package.json": '{"name":"root","private":true}\n',
    "tsconfig.json": '{"extends":"pkg","compilerOptions":{"strict":true}}\n',
    "src/main.ts": "export const main = 1;\n",
    "extra/.keep": "",
    "node_modules/pkg/package.json":
      '{"name":"pkg","version":"1.0.0","tsconfig":"tsconfig.json"}\n',
    "node_modules/pkg/tsconfig.json": `{"compilerOptions":{"module":"nodenext","noEmit":true},"include":["\${configDir}/extra"]}\n`,
  });
  const clock = yield* TestClock.make();
  const now = yield* Clock.currentTimeMillis;
  yield* clock.setTime(now + CLOCK_ADVANCE);
  const workspace = yield* openWorkspace(root, MARKER);
  return { root, workspace, clock, config: files.join(root, "tsconfig.json") };
});

/** @hime5 repo-kit.results.project-inputs-extends-boundary-test.cached-package-extends-project */
const cachedPackageExtendsProject = Effect.gen(function* cachedPackageExtendsProject() {
  const run = yield* packageExtendsProject();
  const runOnce = Effect.fn(function* runOnce() {
    const computed = yield* Ref.make<readonly string[]>([]);
    yield* cachedResults({
      root: run.root,
      tool: TOOL,
      salt: [SALT],
      codec: Schema.String,
    })([run.config], (missing) =>
      Ref.set(computed, missing).pipe(
        Effect.andThen(
          Effect.forEach(
            missing,
            (unit) =>
              withRecordedProject(run.workspace)(unit)(() => Effect.succeed("ok")).pipe(
                Effect.map(
                  (recorded) =>
                    [
                      unit,
                      {
                        result: Option.getOrElse(recorded.value, () => NO_PROJECT),
                        inputs: recorded.inputs,
                      },
                    ] as const,
                ),
              ),
            { concurrency: 1 },
          ),
        ),
        Effect.map((entries) => new Map(entries)),
      ),
    ).pipe(Effect.provideService(Clock.Clock, run.clock));
    return yield* Ref.get(computed);
  });
  const first = yield* runOnce();
  const second = yield* runOnce();

  expect({ first, second }).toStrictEqual({ first: [run.config], second: [] });
}).pipe(Effect.scoped);

/** @hime5 repo-kit.results.project-inputs-extends-boundary-test.reads-include-from-package-config */
const readsIncludeFromPackageConfig = Effect.gen(function* readsIncludeFromPackageConfig() {
  const files = yield* RepositoryFiles;
  const run = yield* packageExtendsProject();
  const recorded = yield* withRecordedProject(run.workspace)(run.config)(() =>
    Effect.succeed("ok"),
  );
  const inputs = Option.getOrThrow(recorded.inputs);
  const sources = pipe(
    inputs.probes,
    Arr.filter(({ kind }) => kind === "sources"),
    Arr.map(({ path }) => path),
  );

  expect(sources).toStrictEqual([files.join(run.root, "extra")]);
}).pipe(Effect.scoped);

const recordsNoInputsForConfig = Effect.fn(function* recordsNoInputsForConfig(
  config: string,
  extra: Readonly<Record<string, string>>,
) {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": '{"name":"root"}\n',
    "tsconfig.json": config,
    "src/main.ts": "export const main = 1;\n",
    ...extra,
  });
  const workspace = yield* openWorkspace(root, MARKER);
  const recorded = yield* withRecordedProject(workspace)(files.join(root, "tsconfig.json"))(() =>
    Effect.succeed("ok"),
  );
  return recorded.inputs;
});

/** @hime5 repo-kit.results.project-inputs-extends-boundary-test.ignores-project-with-references */
const ignoresProjectWithReferences = Effect.gen(function* ignoresProjectWithReferences() {
  const inputs = yield* recordsNoInputsForConfig(
    '{"compilerOptions":{"noEmit":true},"include":["src"],"references":[{"path":"./other"}]}\n',
    {},
  );

  expect(inputs).toStrictEqual(Option.none());
}).pipe(Effect.scoped);

/** @hime5 repo-kit.results.project-inputs-extends-boundary-test.ignores-project-with-missing-package-extends */
const ignoresProjectWithMissingPackageExtends = Effect.gen(
  function* ignoresProjectWithMissingPackageExtends() {
    const inputs = yield* recordsNoInputsForConfig(
      '{"extends":"missing-pkg","compilerOptions":{"noEmit":true},"include":["src"]}\n',
      {},
    );

    expect(inputs).toStrictEqual(Option.none());
  },
).pipe(Effect.scoped);

/** @hime5 repo-kit.results.project-inputs-extends-boundary-test.ignores-project-with-missing-extended-config */
const ignoresProjectWithMissingExtendedConfig = Effect.gen(
  function* ignoresProjectWithMissingExtendedConfig() {
    const inputs = yield* recordsNoInputsForConfig(
      '{"extends":"./missing.json","compilerOptions":{"noEmit":true},"include":["src"]}\n',
      {},
    );

    expect(inputs).toStrictEqual(Option.none());
  },
).pipe(Effect.scoped);

layer(fixtureLayer, { excludeTestServices: true })(
  "recorded projects with package extends",
  (it) => {
    it.effect(
      "reuses the result when tsconfig extends a package through its tsconfig field",
      () => cachedPackageExtendsProject,
    );

    it.effect(
      "reads the include of the config the package points to",
      () => readsIncludeFromPackageConfig,
    );

    it.effect("records no inputs for a config with references", () => ignoresProjectWithReferences);

    it.effect(
      "records no inputs for a config that extends a missing package",
      () => ignoresProjectWithMissingPackageExtends,
    );

    it.effect(
      "records no inputs for a config that extends a missing file",
      () => ignoresProjectWithMissingExtendedConfig,
    );
  },
);

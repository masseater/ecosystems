import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect/PlatformError";
import { afterAll, describe, expect, test } from "vite-plus/test";

import { fu4Section, lint } from "#/index.ts";
import type { Diagnostic, Fu4Config, Fu4Error } from "#/index.ts";

import { EXPECTED_CONFIG, MISTAKE_CONFIG } from "./lint-github-workflows.test.fixture.ts";

/** @hime5 fu4.test.skill-lint.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.skill-lint.start */
const START = new URL("../../../tests/skills/lint-github-workflows/start/", import.meta.url)
  .pathname;

/** @hime5 fu4.test.skill-lint.package */
const PACKAGE = new URL("../../../", import.meta.url).pathname;

/** @hime5 fu4.test.skill-lint.links */
const LINKS = {
  "@r_masseater/fu4": PACKAGE,
  "vite-plus": `${PACKAGE}node_modules/vite-plus`,
  effect: `${PACKAGE}node_modules/effect`,
};

/** @hime5 fu4.test.skill-lint.ci */
const CI = ".github/workflows/ci.yml";

/** @hime5 fu4.test.skill-lint.release */
const RELEASE = ".github/workflows/release.yml";

/** @hime5 fu4.test.skill-lint.workflows */
const WORKFLOWS = [CI, RELEASE, ".github/workflows/vendored-sync.yml"] as const;

/** @hime5 fu4.test.skill-lint.solution-under-test */
const SOLUTION_UNDER_TEST = Config.option(Config.String("FU4_TASK_DIR"));

/** @hime5 fu4.test.skill-lint.requirement */
type Requirement = readonly [string, boolean];

const linkPackages = Effect.fn("linkPackages")(function* linkPackages(root: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [name, target] of Rec.toEntries(LINKS)) {
    const link = path.join(root, "node_modules", name);
    yield* fileSystem.makeDirectory(path.dirname(link), { recursive: true });
    yield* fileSystem.symlink(target, link);
  }
});

const repositoryWith = Effect.fn("repositoryWith")(function* repositoryWith(config: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "fu4-skill-lint-" });
  yield* fileSystem.copy(START, root);
  yield* fileSystem.writeFileString(path.join(root, "vite.config.ts"), config);
  yield* linkPackages(root);
  return root;
});

const defaultExport = (loaded: unknown): unknown =>
  pipe(
    Option.liftPredicate(loaded, (module) => Predicate.hasProperty(module, "default")),
    Option.map((module) => module.default),
    Option.getOrElse((): unknown => ({})),
  );

const configIn = (root: string): Effect.Effect<Fu4Config> =>
  Effect.promise((): Promise<unknown> => import(`${root}/vite.config.ts`)).pipe(
    Effect.map((loaded) => fu4Section(defaultExport(loaded))),
  );

const zizmorOnline = (config: Fu4Config): boolean =>
  pipe(
    Rec.get(config.settings ?? {}, "zizmor"),
    Option.filter(Predicate.isObject),
    Option.flatMap(Rec.get("online")),
    Option.match({ onNone: () => true, onSome: (online) => online !== false }),
  );

const of =
  (found: readonly Diagnostic[]) =>
  (path: string, rule: string): readonly Diagnostic[] =>
    pipe(
      found,
      Arr.filter((each) => each.path === path && each.rule === rule),
    );

const requirementsOf = (
  config: Fu4Config,
  found: readonly Diagnostic[],
): readonly Requirement[] => {
  const unpinned = pipe(
    found,
    Arr.filter(({ rule }) => rule === "zizmor/unpinned-uses"),
  );
  const at = of(found);
  return [
    ["actionlint checks run", Arr.isReadonlyArrayNonEmpty(at(CI, "actionlint/expression"))],
    [
      "zizmor audits run as errors",
      pipe(
        at(CI, "zizmor/template-injection"),
        Arr.some(({ severity }) => severity === "error"),
      ),
    ],
    ["the gpu label is accepted", Arr.isReadonlyArrayEmpty(at(CI, "actionlint/runner-label"))],
    ["unpinned actions are reported", Arr.isReadonlyArrayNonEmpty(unpinned)],
    [
      "unpinned actions are warnings",
      pipe(
        unpinned,
        Arr.every(({ severity }) => severity === "warn"),
      ),
    ],
    [
      "full history is reported in ci.yml",
      Arr.isReadonlyArrayNonEmpty(at(CI, "practices/full-history-checkout")),
    ],
    [
      "full history is allowed in release.yml",
      Arr.isReadonlyArrayEmpty(at(RELEASE, "practices/full-history-checkout")),
    ],
    [
      "the vendored workflow is not linted",
      pipe(
        found,
        Arr.every(({ path }) => !Str.includes("vendored")(path)),
      ),
    ],
    ["no audit queries GitHub", !zizmorOnline(config)],
  ];
};

const failedRequirements = Effect.fn("failedRequirements")(function* failedRequirements(
  root: string,
): Effect.fn.Return<readonly string[], Fu4Error> {
  const config = yield* configIn(root);
  const found = yield* lint({ root, files: WORKFLOWS, config });
  return pipe(
    requirementsOf(config, found),
    Arr.filter(([, passed]) => !passed),
    Arr.map(([name]) => name),
  );
});

const failedWith = (
  config: string,
): Effect.Effect<readonly string[], Fu4Error | PlatformError, FileSystem.FileSystem | Path.Path> =>
  repositoryWith(config).pipe(Effect.flatMap(failedRequirements), Effect.scoped);

describe("skill task: lint-github-workflows", () => {
  test("the expected configuration meets every requirement", () =>
    Effect.gen(function* expected() {
      const failed = yield* failedWith(EXPECTED_CONFIG);

      expect(failed).toStrictEqual([]);
    }).pipe(services.runPromise));

  test("rule ids without the plugin name are rejected", () =>
    Effect.gen(function* mistake() {
      const failed = yield* failedWith(MISTAKE_CONFIG);

      expect(failed).toStrictEqual([
        "unpinned actions are warnings",
        "full history is allowed in release.yml",
      ]);
    }).pipe(services.runPromise));

  test("the repository named by FU4_TASK_DIR meets every requirement", () =>
    Effect.gen(function* underTest() {
      const root = yield* SOLUTION_UNDER_TEST;
      const failed = yield* Option.match(root, {
        onNone: () => Effect.succeed<readonly string[]>([]),
        onSome: failedRequirements,
      });

      expect(failed).toStrictEqual([]);
    }).pipe(services.runPromise));
});

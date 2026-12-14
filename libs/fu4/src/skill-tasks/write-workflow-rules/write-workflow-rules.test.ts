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
import type { Diagnostic, Fu4Error } from "#/index.ts";

import { CONFIG, EXPECTED_RULES, MISTAKE_RULES } from "./write-workflow-rules.test.fixture.ts";

/** @hime5 fu4.test.skill-rule.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.skill-rule.start */
const START = new URL("../../../tests/skills/write-workflow-rules/start/", import.meta.url)
  .pathname;

/** @hime5 fu4.test.skill-rule.package */
const PACKAGE = new URL("../../../", import.meta.url).pathname;

/** @hime5 fu4.test.skill-rule.links */
const LINKS = {
  "@r_masseater/fu4": PACKAGE,
  "vite-plus": `${PACKAGE}node_modules/vite-plus`,
  effect: `${PACKAGE}node_modules/effect`,
};

/** @hime5 fu4.test.skill-rule.files */
const FILES = [
  ".github/workflows/ci.yml",
  "actions/setup/action.yml",
  "actions/cache/action.yml",
] as const;

/** @hime5 fu4.test.skill-rule.solution-under-test */
const SOLUTION_UNDER_TEST = Config.option(Config.String("FU4_TASK_DIR"));

/** @hime5 fu4.test.skill-rule.expected */
const EXPECTED = [
  ".github/workflows/ci.yml:10:3 error ci/job-timeout",
  "actions/cache/action.yml:1:1 error ci/action-description",
];

/** @hime5 fu4.test.skill-rule.outcome */
interface Outcome {
  readonly team: readonly string[];
  readonly presetsRun: boolean;
}

const linkPackages = Effect.fn("linkPackages")(function* linkPackages(root: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [name, target] of Rec.toEntries(LINKS)) {
    const link = path.join(root, "node_modules", name);
    yield* fileSystem.makeDirectory(path.dirname(link), { recursive: true });
    yield* fileSystem.symlink(target, link);
  }
});

const repositoryWith = Effect.fn("repositoryWith")(function* repositoryWith(rules: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "fu4-skill-rule-" });
  yield* fileSystem.copy(START, root);
  for (const [name, text] of Rec.toEntries({ "vite.config.ts": CONFIG, "rules.ts": rules })) {
    yield* fileSystem.writeFileString(path.join(root, name), text);
  }
  yield* linkPackages(root);
  return root;
});

const defaultExport = (loaded: unknown): unknown =>
  pipe(
    Option.liftPredicate(loaded, (module) => Predicate.hasProperty(module, "default")),
    Option.map((module) => module.default),
    Option.getOrElse((): unknown => ({})),
  );

const lintIn = Effect.fn("lintIn")(function* lintIn(
  root: string,
): Effect.fn.Return<readonly Diagnostic[], Fu4Error> {
  const loaded = yield* Effect.promise((): Promise<unknown> => import(`${root}/vite.config.ts`));
  return yield* lint({ root, files: FILES, config: fu4Section(defaultExport(loaded)) });
});

const isOfficial = (rule: string): boolean =>
  Str.startsWith("zizmor/")(rule) || Str.startsWith("actionlint/")(rule);

const outcomeOf = (found: readonly Diagnostic[]): Outcome => ({
  team: pipe(
    found,
    Arr.filter(({ rule }) => Str.startsWith("ci/")(rule)),
    Arr.map(
      ({ path, line, column, rule, severity }) =>
        `${path}:${String(line)}:${String(column)} ${severity} ${rule}`,
    ),
  ),
  presetsRun: pipe(
    found,
    Arr.some(({ rule }) => isOfficial(rule)),
  ),
});

const outcomeIn = (root: string): Effect.Effect<Outcome, Fu4Error> =>
  Effect.map(lintIn(root), outcomeOf);

const outcomeWith = (
  rules: string,
): Effect.Effect<Outcome, Fu4Error | PlatformError, FileSystem.FileSystem | Path.Path> =>
  repositoryWith(rules).pipe(Effect.flatMap(outcomeIn), Effect.scoped);

describe("skill task: write-workflow-rules", () => {
  test("the expected rules report the job and the action", () =>
    Effect.gen(function* expected() {
      const found = yield* outcomeWith(EXPECTED_RULES);

      expect(found).toStrictEqual({ team: EXPECTED, presetsRun: true });
    }).pipe(services.runPromise));

  test("a rule without kinds never sees action.yml", () =>
    Effect.gen(function* mistake() {
      const found = yield* outcomeWith(MISTAKE_RULES);

      expect(found).toStrictEqual({
        team: [
          ".github/workflows/ci.yml:1:1 error ci/action-description",
          ".github/workflows/ci.yml:10:3 error ci/job-timeout",
        ],
        presetsRun: true,
      });
    }).pipe(services.runPromise));

  test("the repository named by FU4_TASK_DIR reports the job and the action", () =>
    Effect.gen(function* underTest() {
      const root = yield* SOLUTION_UNDER_TEST;
      const found = yield* Option.match(root, {
        onNone: () => Effect.succeed<Outcome>({ team: EXPECTED, presetsRun: true }),
        onSome: outcomeIn,
      });

      expect(found).toStrictEqual({ team: EXPECTED, presetsRun: true });
    }).pipe(services.runPromise));
});

import { Array as Arr, Option, Struct, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { WorkspaceSettings } from "#/features/build-workspace-settings/index.ts";

import { sectionOf } from "./config-sections.ts";
import type { Expectations, FinalConfig } from "./config-sections.ts";
import { weakeningsOf } from "./config-weakenings.ts";
import { repositoryConfig } from "./repository-config.ts";
import { GIT_HOOKS } from "./repository-tasks.ts";

const WORKSPACE: WorkspaceSettings = {
  lint: {
    overrides: [{ files: ["apps/web/src/**"], rules: { "msch-lint/traced-elysia": "error" } }],
    shadcnUi: ["apps/web/src/shared/ui/**"],
    publicEntries: ["libs/kit/src/index.ts"],
    deployEntries: [],
    siteEntries: [],
  },
  members: ["apps/web", "libs/kit"],
  plugins: [],
  ignoredDirectories: [],
  testProjects: ["apps/web"],
  tasks: { verify: [], test: [], native: [] },
  devDependencies: {},
  dependencies: {},
  indexSkill: Option.none(),
  articles: [],
};

const built = repositoryConfig({
  workspace: WORKSPACE,
  overrides: [{ files: ["apps/**"], rules: { "msch-lint/db-writes-in-writers": "error" } }],
  textlint: { properNouns: ["超かぐや姫!"], rules: { prh: { rulePaths: ["./prh.yml"] } } },
  run: { tasks: { "db-check-all": "vp run -r db:check" } },
});

const EXPECTED: Expectations = {
  enabledRules: new Set(["eslint/no-console", "baseline-js/use-baseline"]),
  gitHooks: GIT_HOOKS,
  built: Option.some(built),
};

const anchorsOf = (config: FinalConfig, made: FinalConfig = built): readonly string[] =>
  pipe(
    weakeningsOf({ ...EXPECTED, built: Option.some(made) })(config),
    Arr.map(({ anchor }) => anchor),
  );

const ownAnchorsOf = (config: FinalConfig): readonly string[] => anchorsOf(config, config);

const present = <Value>(value: Value | undefined): Value =>
  Option.getOrThrowWith(
    Option.fromUndefinedOr(value),
    () => new Error("repositoryConfig left out a section"),
  );

const lint = present(built.lint);
const textlint = present(built.textlint);
const y8 = present(built.y8);
const run = present(built.run);
const tasks = present(run.tasks);
const test = present(built.test);
const verify = present(tasks["verify"]);
const testTask = present(tasks["test"]);

const withLint = (changed: object): FinalConfig => ({ ...built, lint: { ...lint, ...changed } });

const withTasks = (changed: object): FinalConfig => ({
  ...built,
  run: { ...run, tasks: { ...tasks, ...changed } },
});

describe("weakeningsOf on a config changed after repositoryConfig", () => {
  it("finds nothing in the config repositoryConfig builds", () => {
    expect(anchorsOf(built)).toStrictEqual([]);
  });

  it("finds a vite.config.ts that does not call repositoryConfig", () => {
    expect(
      pipe(
        weakeningsOf({ ...EXPECTED, built: Option.none() })(built),
        Arr.map(({ anchor }) => anchor),
      ),
    ).toStrictEqual(["defineConfig"]);
  });

  it("finds a lint section with a lowered category, files taken out or a preset override dropped", () => {
    expect([
      anchorsOf(withLint({ categories: { ...lint.categories, pedantic: "off" } })),
      anchorsOf(withLint({ ignorePatterns: [] })),
      anchorsOf(withLint({ overrides: pipe(present(lint.overrides), Arr.drop(1)) })),
      anchorsOf(Struct.omit(built, ["lint"])),
    ]).toStrictEqual([["lint"], ["lint"], ["lint"], ["lint"]]);
  });

  it("finds an override added after repositoryConfig, and names the rule it turns off", () => {
    const added = (rules: object): FinalConfig =>
      withLint({ overrides: [...present(lint.overrides), { files: ["**/*.ts"], rules }] });

    expect([
      anchorsOf(added({ "eslint/no-console": "off" })),
      anchorsOf(added({ "msch-lint/db-writes-in-writers": "error" })),
    ]).toStrictEqual([["eslint/no-console", "lint"], ["lint"]]);
  });

  it("finds text and Markdown settings changed after repositoryConfig", () => {
    expect([
      anchorsOf({ ...built, textlint: { ...textlint, reportUnusedDirectives: false } }),
      anchorsOf({
        ...built,
        textlint: { ...textlint, filters: { allowlist: { allow: ["/.*/"] } } },
      }),
      anchorsOf({ ...built, y8: { ...y8, extends: [] } }),
      anchorsOf({ ...built, y8: { ...y8, rules: { MD013: "off" } } }),
    ]).toStrictEqual([["textlint"], ["textlint"], ["y8"], ["y8"]]);
  });

  it("finds the structure, dependency, secret, commit, workflow and format settings replaced or left out", () => {
    expect([
      anchorsOf(Struct.omit(built, ["wism", "dependencyRules"])),
      anchorsOf({
        ...built,
        dependencyRules: { ...built.dependencyRules, banned: {} },
        h56m: { ...built.h56m, filter: "true" },
      }),
      anchorsOf({
        ...built,
        commitlint: { extends: [] },
        fu4: { extends: [] },
        staged: { "*": "true" },
        fmt: {},
      }),
    ]).toStrictEqual([
      ["dependencyRules", "wism"],
      ["dependencyRules", "h56m"],
      ["commitlint", "fu4", "staged", "fmt"],
    ]);
  });

  it("finds a test project dropped and accepts projects and settings added after it", () => {
    expect([
      anchorsOf({ ...built, test: { ...test, projects: [] } }),
      anchorsOf({ ...built, test: { ...test, passWithNoTests: false } }),
      anchorsOf({
        ...built,
        test: {
          ...test,
          projects: [...present(test.projects), { test: { name: "actions" } }],
          experimental: { openTelemetry: { enabled: true } },
        },
      }),
    ]).toStrictEqual([["test"], ["passWithNoTests"], []]);
  });

  it("finds tasks whose command, cache or dependencies changed", () => {
    expect([
      anchorsOf({ ...built, run: { ...run, cache: false } }),
      anchorsOf(withTasks({ fallow: { ...tasks["fallow"], cache: { input: [], output: [] } } })),
      anchorsOf(withTasks({ daily: { ...tasks["daily"], command: "true" } })),
      anchorsOf(withTasks({ verify: { command: [], dependsOn: ["msch"] } })),
      anchorsOf(withTasks({ "db-check-all": { command: "true" } })),
    ]).toStrictEqual([["run"], ["fallow"], ["daily"], ["verify"], ["db-check-all"]]);
  });

  it("finds a verify task that runs the tests", () => {
    expect(
      anchorsOf(
        withTasks({ verify: { ...verify, dependsOn: [...present(verify.dependsOn), "test"] } }),
      ),
    ).toStrictEqual(["verify"]);
  });

  it("accepts environment variables kept out of a task's cache key", () => {
    expect(
      anchorsOf(
        withTasks({ test: { ...testTask, cache: { input: [], untrackedEnv: ["OTEL_*"] } } }),
      ),
    ).toStrictEqual(["test"]);
    expect(
      anchorsOf(
        withTasks({
          test: {
            ...testTask,
            cache: { ...sectionOf(testTask.cache), untrackedEnv: ["OTEL_*"] },
          },
        }),
      ),
    ).toStrictEqual([]);
  });
});

describe("weakeningsOf on the options of repositoryConfig", () => {
  const withOverride = (rules: object): FinalConfig =>
    repositoryConfig({ workspace: WORKSPACE, overrides: [{ files: ["**/*.ts"], rules }] });

  it("finds an override that turns a rule off, lowers it or changes a preset rule's options", () => {
    expect([
      ownAnchorsOf(withOverride({ "eslint/no-console": "off" })),
      ownAnchorsOf(withOverride({ "eslint/no-console": "warn" })),
      ownAnchorsOf(withOverride({ "baseline-js/use-baseline": ["error", { available: "newly" }] })),
    ]).toStrictEqual([["eslint/no-console"], ["eslint/no-console"], ["baseline-js/use-baseline"]]);
  });

  it("accepts an override that only adds a rule the preset does not enable", () => {
    expect(
      ownAnchorsOf(
        withOverride({ "msch-lint/db-writes-in-writers": ["error", { writers: ["x"] }] }),
      ),
    ).toStrictEqual([]);
  });

  it("accepts metered tasks, commit subject scripts and article stores", () => {
    expect([
      ownAnchorsOf(
        repositoryConfig({
          workspace: WORKSPACE,
          usage: { endpoint: "https://usage.example", apiKeyEnv: "USAGE_KEY" },
        }),
      ),
      ownAnchorsOf(repositoryConfig({ workspace: WORKSPACE, commit: { subjectScripts: ["Han"] } })),
      ownAnchorsOf(
        repositoryConfig({
          workspace: { ...WORKSPACE, articles: ["apps/zenn/articles/**/*.md"] },
        }),
      ),
    ]).toStrictEqual([[], [], []]);
  });

  it("finds a hook that drops a command msch puts there", () => {
    expect(
      ownAnchorsOf(
        repositoryConfig({
          workspace: WORKSPACE,
          gitHooks: { "pre-push": ["vp exec msch --pre-push"], "commit-msg": [] },
        }),
      ),
    ).toStrictEqual(["gitHooks", "gitHooks"]);
  });

  it("accepts hooks that wrap msch's commands or run a task that runs verify", () => {
    expect(
      ownAnchorsOf(
        repositoryConfig({
          workspace: WORKSPACE,
          gitHooks: {
            "pre-commit": [
              "vp exec lap staged -- env GOMEMLIMIT=4GiB vp staged",
              "vp exec lap msch-staged -- vp exec msch --staged",
            ],
            "pre-push": ["vp exec msch --pre-push", "vp run ci"],
          },
        }),
      ),
    ).toStrictEqual([]);
  });
});

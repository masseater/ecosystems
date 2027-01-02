import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Ref, Schema, String as Str, pipe } from "effect";
import type { Scope } from "effect";
import { isIdentifier } from "tsrs/ast/is";
import { expect } from "vite-plus/test";

import { openWorkspace, withProject } from "#/project/index.ts";
import type { withIndexedProject } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import {
  FixtureFiles,
  directoryWith,
  fixtureLayer,
  gitRepositoryWith,
} from "#/repository-fixtures.ts";
import { descendantsOf } from "#/syntax.ts";

import { withRecordedProject } from "./project-inputs.ts";
import { cachedResults } from "./result-cache.ts";
import type { Computed } from "./result-cache.ts";

type Project = Parameters<Parameters<ReturnType<ReturnType<typeof withProject>>>[0]>[0];
type Workspace = Parameters<typeof withIndexedProject>[0];

const stringifyUnknown = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 repo-kit.test.project-inputs.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.project-inputs.tool */
const TOOL = "projects";

/** @hime5 repo-kit.test.project-inputs.salt */
const SALT = "first";

/** @hime5 repo-kit.test.project-inputs.line */
const LINE = "\n";

/** @hime5 repo-kit.test.project-inputs.no-project */
const NO_PROJECT = "none";

/** @hime5 repo-kit.test.project-inputs.dependency-segment */
const DEPENDENCY_SEGMENT = "/node_modules/";

/** @hime5 repo-kit.test.project-inputs.lockfile */
const LOCKFILE = "pnpm-lock.yaml";

/** @hime5 repo-kit.test.project-inputs.settle-time */
const SETTLE_TIME = "20 millis";

/** @hime5 repo-kit.test.project-inputs.configs */
const CONFIGS = [
  "packages/app/tsconfig.json",
  "packages/leaf/tsconfig.json",
  "packages/shared/tsconfig.json",
] as const;

/** @hime5 repo-kit.test.project-inputs.extended-config */
const EXTENDED_CONFIG = { extends: "../../tsconfig.base.json", include: ["src"] } as const;

/** @hime5 repo-kit.test.project-inputs.excluding-config */
const EXCLUDING_CONFIG = { ...EXTENDED_CONFIG, exclude: ["src/fixtures"] } as const;

/** @hime5 repo-kit.test.project-inputs.project-run */
interface ProjectRun {
  readonly results: readonly string[];
  readonly computed: readonly string[];
}

const fixtureFiles = Effect.fn(function* fixtureFiles() {
  const config = yield* stringifyUnknown(EXTENDED_CONFIG);
  return {
    [LOCKFILE]: "lockfileVersion: '9.0'\n",
    ".gitignore": "node_modules\n",
    "node_modules/.modules.yaml": "layoutVersion: 5\n",
    "package.json": yield* stringifyUnknown({ name: "root", private: true }),
    "pnpm-workspace.yaml": "packages:\n  - packages/*\n",
    "tsconfig.base.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
    }),
    "packages/shared/package.json": yield* stringifyUnknown({
      name: "shared",
      type: "module",
      exports: { ".": "./src/index.ts" },
    }),
    "packages/shared/tsconfig.json": config,
    "packages/shared/src/index.ts": 'export const color = "red" as const;\n',
    "packages/app/package.json": yield* stringifyUnknown({
      name: "app",
      type: "module",
      dependencies: { shared: "workspace:*" },
    }),
    "packages/app/tsconfig.json": config,
    "packages/app/src/main.ts": 'import { color } from "shared";\nexport const picked = color;\n',
    "packages/leaf/package.json": yield* stringifyUnknown({ name: "leaf", type: "module" }),
    "packages/leaf/tsconfig.json": yield* stringifyUnknown(EXCLUDING_CONFIG),
    "packages/leaf/src/leaf.ts": "export const leaf = 1;\n",
    "packages/leaf/src/extra.ts": "export const extra = 2;\n",
    "packages/leaf/src/uses.ts":
      'import { util } from "../lib/util.js";\nimport { later } from "../gen/later.js";\nexport const used = [util, later] as const;\n',
    "packages/leaf/lib/util.d.ts": "export declare const util: number;\n",
  };
});

const fixtureRepository = Effect.fn(function* fixtureRepository() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const contents = yield* fixtureFiles();
  const root = yield* gitRepositoryWith(contents);
  yield* fixtures.symlink(
    files.join(root, "packages/shared"),
    files.join(root, "packages/app/node_modules/shared"),
  );
  return root;
});

const typesIn =
  (checker: Project["checker"], root: string) =>
  (file: Project["sourceFiles"][number]): readonly string[] =>
    pipe(
      descendantsOf(file),
      Arr.filter(isIdentifier),
      Arr.map((node) => {
        const type = checker.typeToString(checker.getTypeAtLocation(node));
        return `${pipe(file.fileName, Str.slice(root.length))}#${node.text}: ${type}`;
      }),
    );

const described =
  (root: string) =>
  (project: Project): Effect.Effect<string> =>
    Effect.sync(() =>
      pipe(
        project.sourceFiles,
        Arr.filter((file) => !Str.includes(DEPENDENCY_SEGMENT)(file.fileName)),
        Arr.flatMap(typesIn(project.checker, root)),
        Arr.prependAll([...Option.toArray(project.packageName), ...project.workspaceDependencies]),
        Arr.join(LINE),
      ),
    );

const recordedProject =
  (workspace: Workspace) =>
  (config: string): Effect.Effect<readonly [string, Computed<string>], never, RepositoryFiles> =>
    withRecordedProject(workspace)(config)(described(workspace.root)).pipe(
      Effect.map((recorded) => {
        const result = Option.getOrElse(recorded.value, () => NO_PROJECT);
        return [config, { result, inputs: recorded.inputs }] as const;
      }),
    );

const configsIn = Effect.fn(function* configsIn(
  root: string,
): Effect.fn.Return<readonly string[], never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  return pipe(
    CONFIGS,
    Arr.map((config) => files.join(root, config)),
  );
});

const recordedProjects = (
  workspace: Workspace,
  missing: readonly string[],
): Effect.Effect<ReadonlyMap<string, Computed<string>>, never, RepositoryFiles> =>
  Effect.forEach(missing, recordedProject(workspace), { concurrency: 1 }).pipe(
    Effect.map((pairs) => new Map(pairs)),
  );

const cachedRun = Effect.fn(function* cachedRun(
  root: string,
  salt: string,
): Effect.fn.Return<ProjectRun, never, RepositoryFiles | Scope.Scope> {
  const files = yield* RepositoryFiles;
  const workspace = yield* openWorkspace(root, MARKER);
  const computed = yield* Ref.make<readonly string[]>([]);
  const configs = yield* configsIn(root);
  const results = yield* cachedResults({ root, tool: TOOL, salt: [salt], codec: Schema.String })(
    configs,
    (missing) =>
      Ref.set(computed, missing).pipe(Effect.andThen(recordedProjects(workspace, missing))),
  );
  const units = yield* Ref.get(computed);
  const relative = pipe(
    units,
    Arr.map((unit) => files.relative(root, unit)),
  );
  return { results, computed: Arr.sort(relative, Str.Order) };
});

const fullRun = Effect.fn(function* fullRun(
  root: string,
): Effect.fn.Return<readonly string[], never, RepositoryFiles | Scope.Scope> {
  const workspace = yield* openWorkspace(root, MARKER);
  const configs = yield* configsIn(root);
  const results = yield* Effect.forEach(
    configs,
    (config) => withProject(workspace)(config)(described(root)),
    { concurrency: 1 },
  );
  return pipe(results, Arr.map(Option.getOrElse(() => NO_PROJECT)));
});

const rewritten = (
  name: string,
  text: string,
): ((root: string) => Effect.Effect<void, never, FixtureFiles | RepositoryFiles>) =>
  Effect.fn(function* rewrite(
    root: string,
  ): Effect.fn.Return<void, never, FixtureFiles | RepositoryFiles> {
    const fixtures = yield* FixtureFiles;
    const files = yield* RepositoryFiles;
    yield* fixtures.writeFile(files.join(root, name), text);
  });

const removed = (name: string): ((root: string) => Effect.Effect<void, never, RepositoryFiles>) =>
  Effect.fn(function* remove(root: string): Effect.fn.Return<void, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    yield* files.removeFile(files.join(root, name));
  });

const unchanged = (): Effect.Effect<void> => Effect.void;

/** @hime5 repo-kit.test.project-inputs.compared-run */
interface ComparedRun {
  readonly incremental: readonly string[];
  readonly full: readonly string[];
  readonly computed: readonly string[];
}

/** @hime5 repo-kit.test.project-inputs.change */
type Change = (
  root: string,
) => Effect.Effect<void, Schema.SchemaError, FixtureFiles | RepositoryFiles>;

const runAfter = Effect.fn(function* runAfter(
  change: Change,
  salt: string,
): Effect.fn.Return<ComparedRun, Schema.SchemaError, FixtureFiles | RepositoryFiles | Scope.Scope> {
  const root = yield* fixtureRepository();
  yield* Effect.sleep(SETTLE_TIME);
  yield* cachedRun(root, SALT).pipe(Effect.scoped);
  yield* change(root);
  yield* Effect.sleep(SETTLE_TIME);
  const incremental = yield* cachedRun(root, salt).pipe(Effect.scoped);
  const full = yield* fullRun(root).pipe(Effect.scoped);
  return { incremental: incremental.results, full, computed: incremental.computed };
});

const rewrittenJson =
  (name: string, value: unknown): Change =>
  (root) =>
    stringifyUnknown(value).pipe(Effect.flatMap((text) => rewritten(name, text)(root)));

const EVERYTHING = Arr.sort(CONFIGS, Str.Order);

/** @hime5 repo-kit.test.project-inputs.shared-readers */
const SHARED_READERS = ["packages/app/tsconfig.json", "packages/shared/tsconfig.json"] as const;

/** @hime5 repo-kit.test.project-inputs.leaf */
const LEAF = ["packages/leaf/tsconfig.json"] as const;

/** @hime5 repo-kit.test.project-inputs.change-case */
interface ChangeCase {
  readonly name: string;
  readonly change: Change;
  readonly salt: string;
  readonly computed: readonly string[];
}

/** @hime5 repo-kit.test.project-inputs.cases */
const CASES: readonly ChangeCase[] = [
  {
    name: "reads no project again when nothing changed",
    change: unchanged,
    salt: SALT,
    computed: [],
  },
  {
    name: "reads again only the project that holds an edited file",
    change: rewritten("packages/leaf/src/leaf.ts", "export const leaf = 3;\n"),
    salt: SALT,
    computed: LEAF,
  },
  {
    name: "reads again every project whose program holds an edited file of another workspace",
    change: rewritten("packages/shared/src/index.ts", 'export const color = "blue";\n'),
    salt: SALT,
    computed: SHARED_READERS,
  },
  {
    name: "reads again only the project whose include gains an added file",
    change: rewritten("packages/leaf/src/added.ts", "export const added = 4;\n"),
    salt: SALT,
    computed: LEAF,
  },
  {
    name: "reads no project again after a file that no tsconfig includes was added",
    change: rewritten("packages/leaf/notes.md", "# Notes\n"),
    salt: SALT,
    computed: [],
  },
  {
    name: "reads no project again after a file was added to the repository root",
    change: rewritten("NOTES.md", "# Notes\n"),
    salt: SALT,
    computed: [],
  },
  {
    name: "reads again the project whose include holds a file added under its exclude",
    change: rewritten("packages/leaf/src/fixtures/sample.ts", "export const sample = 5;\n"),
    salt: SALT,
    computed: LEAF,
  },
  {
    name: "reads again the project whose import resolves to an added file first",
    change: rewritten("packages/leaf/lib/util.ts", 'export const util = "text";\n'),
    salt: SALT,
    computed: LEAF,
  },
  {
    name: "reads again the project whose unresolved import resolves to an added file",
    change: rewritten("packages/leaf/gen/later.ts", "export const later = true;\n"),
    salt: SALT,
    computed: LEAF,
  },
  {
    name: "reads again only the projects that see a file added to another workspace",
    change: rewritten("packages/shared/src/added.ts", "export const added = 6;\n"),
    salt: SALT,
    computed: SHARED_READERS,
  },
  {
    name: "reads again the project that held a removed file",
    change: removed("packages/leaf/src/extra.ts"),
    salt: SALT,
    computed: LEAF,
  },
  {
    name: "reads again every project that extends an edited tsconfig",
    change: rewrittenJson("tsconfig.base.json", {
      compilerOptions: { strict: false, module: "nodenext", noEmit: true },
    }),
    salt: SALT,
    computed: EVERYTHING,
  },
  {
    name: "reads again every project that reads an edited package.json",
    change: rewrittenJson("packages/shared/package.json", {
      name: "shared",
      type: "module",
      exports: { ".": "./src/index.ts" },
      version: "2.0.0",
    }),
    salt: SALT,
    computed: SHARED_READERS,
  },
  {
    name: "reads every project again after the lockfile changed",
    change: rewritten(LOCKFILE, "lockfileVersion: '9.1'\n"),
    salt: SALT,
    computed: EVERYTHING,
  },
  {
    name: "reads every project again after the implementation changed",
    change: unchanged,
    salt: "second",
    computed: EVERYTHING,
  },
];

const checkedCase = Effect.fn(function* checkedCase(
  each: ChangeCase,
): Effect.fn.Return<void, Schema.SchemaError, FixtureFiles | RepositoryFiles | Scope.Scope> {
  const run = yield* runAfter(each.change, each.salt);

  expect(run.incremental).toStrictEqual(run.full);
  expect(run.computed).toStrictEqual(each.computed);
});

/** @hime5 repo-kit.test.project-inputs.missing-config */
const missingConfig = Effect.gen(function* missingConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
  });
  const workspace = yield* openWorkspace(root, MARKER);
  const recorded = yield* withRecordedProject(workspace)(files.join(root, "missing.json"))(() =>
    Effect.succeed("worked"),
  );

  expect(recorded.value).toStrictEqual(Option.none());
}).pipe(Effect.scoped);

layer(fixtureLayer, { excludeTestServices: true })("recorded projects", (it) => {
  for (const each of CASES) {
    it.effect(each.name, () => checkedCase(each));
  }
});

layer(fixtureLayer)("recorded projects without config", (it) => {
  it.effect("returns no project when the tsconfig does not exist", () => missingConfig);
});

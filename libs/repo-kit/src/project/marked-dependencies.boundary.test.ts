import { layer } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  Number as Num,
  Option,
  Ref,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, FixtureFiles, fixtureLayer } from "#/repository-fixtures.ts";

import { openWorkspace, withProject } from "./project.ts";

const stringifyUnknown = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 repo-kit.test.marked-dependencies.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.marked-dependencies.stored-directory */
const STORED_DIRECTORY = "node_modules/.cache/repo-kit/marks";

/** @hime5 repo-kit.test.marked-dependencies.installed-packages */
const INSTALLED_PACKAGES = 3;

/** @hime5 repo-kit.test.marked-dependencies.declarations-file */
const DECLARATIONS_FILE = "/index.d.ts";

/** @hime5 repo-kit.test.marked-dependencies.lockfile */
const LOCKFILE = "lockfileVersion: '9.0'\n";

const manifestOf = (
  name: string,
  dependencies: Readonly<Record<string, string>>,
): Effect.Effect<string, Schema.SchemaError> =>
  stringifyUnknown({ name, version: "1.0.0", types: "./index.d.ts", dependencies });

const fixtureConfig = Effect.fn(function* fixtureConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({
      name: "fixture",
      dependencies: { bridge: "1.0.0", marked: "1.0.0", plain: "1.0.0" },
    }),
    "pnpm-lock.yaml": LOCKFILE,
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": "export const chosen = 1;\n",
    "node_modules/marked/package.json": yield* manifestOf("marked", {}),
    "node_modules/marked/index.d.ts": `/** ${MARKER} marked.mode */\nexport type Mode = "a" | "b";\n`,
    "node_modules/plain/package.json": yield* manifestOf("plain", {}),
    "node_modules/plain/index.d.ts": "export type Plain = string;\n",
    "node_modules/bridge/package.json": yield* manifestOf("bridge", { marked: "1.0.0" }),
    "node_modules/bridge/index.d.ts": "export type Bridge = number;\n",
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

const linkedConfig = Effect.fn(function* linkedConfig() {
  const files = yield* RepositoryFiles;
  const fixtures = yield* FixtureFiles;
  const { root, config } = yield* fixtureConfig();
  const linkedManifest = yield* manifestOf("linked", {});
  yield* fixtures.writeFile(files.join(root, "linked/package.json"), linkedManifest);
  yield* fixtures.writeFile(files.join(root, "linked/index.d.ts"), "export type Linked = 1;\n");
  yield* fixtures.symlink(files.join(root, "linked"), files.join(root, "node_modules/linked"));
  const manifest = yield* stringifyUnknown({
    name: "fixture",
    dependencies: { bridge: "1.0.0", linked: "1.0.0", marked: "1.0.0", plain: "1.0.0" },
  });
  yield* fixtures.writeFile(files.join(root, "package.json"), manifest);
  return { root, config };
});

const programPackagesIn = Effect.fn(function* programPackagesIn(root: string, config: string) {
  const files = yield* RepositoryFiles;
  const workspace = yield* openWorkspace(root, MARKER);
  const found = yield* withProject(workspace)(config)((project) =>
    Effect.sync(() =>
      pipe(
        project.programFiles,
        Arr.filter((file) => Str.endsWith(DECLARATIONS_FILE)(file)),
        Arr.map((file) => files.basename(files.dirname(file))),
      ),
    ),
  );
  return Option.getOrThrow(found);
});

const storedMarksIn = Effect.fn(function* storedMarksIn(root: string) {
  const files = yield* RepositoryFiles;
  return yield* files.walkDirectory(files.join(root, STORED_DIRECTORY));
});

/** @hime5 repo-kit.test.marked-dependencies.adds-marked-dependencies */
const addsMarkedDependencies = Effect.gen(function* addsMarkedDependencies() {
  const { root, config } = yield* fixtureConfig();
  const packages = yield* programPackagesIn(root, config).pipe(Effect.scoped);

  expect(Arr.sort(packages, Str.Order)).toStrictEqual(["bridge", "marked"]);
});

/** @hime5 repo-kit.test.marked-dependencies.reuses-stored-marks */
const reusesStoredMarks = Effect.gen(function* reusesStoredMarks() {
  const { root, config } = yield* fixtureConfig();
  const cold = yield* programPackagesIn(root, config).pipe(Effect.scoped);
  const warm = yield* programPackagesIn(root, config).pipe(Effect.scoped);
  const stored = yield* storedMarksIn(root);

  expect(warm).toStrictEqual(cold);
  expect(stored).toHaveLength(INSTALLED_PACKAGES);
});

/** @hime5 repo-kit.test.marked-dependencies.no-declaration-reads */
const NO_DECLARATION_READS = 0;

/** @hime5 repo-kit.test.marked-dependencies.reuses-stored-marks-without-declaration-reads */
const reusesStoredMarksWithoutDeclarationReads = Effect.gen(
  function* reusesStoredMarksWithoutDeclarationReads() {
    const { root, config } = yield* fixtureConfig();
    const cold = yield* programPackagesIn(root, config).pipe(Effect.scoped);
    const files = yield* RepositoryFiles;
    const reads = yield* Ref.make(NO_DECLARATION_READS);
    const counted = RepositoryFiles.of({
      ...files,
      readFile: (file) =>
        Effect.when(
          Ref.update(reads, Num.increment),
          Effect.succeed(Str.endsWith("/index.d.ts")(file)),
        ).pipe(Effect.andThen(files.readFile(file))),
    });
    const warm = yield* programPackagesIn(root, config).pipe(
      Effect.scoped,
      Effect.provideService(RepositoryFiles, counted),
    );
    const declarationReads = yield* Ref.get(reads);

    expect({ warm, declarationReads }).toStrictEqual({
      warm: cold,
      declarationReads: NO_DECLARATION_READS,
    });
  },
);

/** @hime5 repo-kit.test.marked-dependencies.keeps-workspace-dependencies */
const keepsWorkspaceDependencies = Effect.gen(function* keepsWorkspaceDependencies() {
  const { root, config } = yield* linkedConfig();
  const packages = yield* programPackagesIn(root, config).pipe(Effect.scoped);

  expect(Arr.sort(packages, Str.Order)).toStrictEqual(["bridge", "linked", "marked"]);
});

layer(fixtureLayer)("marked dependencies", (it) => {
  it.effect(
    "adds the declarations of dependencies that carry the marker, or depend on one that does, to the program",
    () => addsMarkedDependencies,
  );

  it.effect("stores one mark per installed dependency and reuses it", () => reusesStoredMarks);

  it.effect(
    "reads no declaration files when the stored marks are reused",
    () => reusesStoredMarksWithoutDeclarationReads,
  );

  it.effect(
    "keeps the declarations of a workspace dependency without the marker in the program",
    () => keepsWorkspaceDependencies,
  );
});

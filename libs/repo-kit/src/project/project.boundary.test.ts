import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Exit, Option, Record as Rec, Schema, Tracer, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer, gitRepositoryWith } from "#/repository-fixtures.ts";

import { listConfigFiles, mentions, openWorkspace, withProject } from "./project.ts";

const stringifyUnknown = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 repo-kit.test.project.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.project.load-attributes */
const LOAD_ATTRIBUTES = [
  "msch.compiler.memory.rss",
  "msch.compiler.requests",
  "msch.compiler.round_trip_ms",
  "msch.compiler.server_ms",
  "msch.project.config",
  "msch.project.program_files",
  "msch.project.source_files",
  "process.memory.heap_used",
  "process.memory.rss",
] as const;

const fixtureConfig = Effect.fn(function* fixtureConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": "export const answer = 42;\n",
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

/** @hime5 repo-kit.test.project.measures-on-its-own-span */
const measuresOnItsOwnSpan = Effect.gen(function* measuresOnItsOwnSpan() {
  const spans: Tracer.Span[] = [];
  const recording = Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);
      spans.push(span);
      return span;
    },
  });
  const { root, config } = yield* fixtureConfig();
  const workspace = yield* openWorkspace(root, MARKER);
  yield* withProject(workspace)(config)(() => Effect.void).pipe(Effect.withTracer(recording));
  const load = yield* pipe(
    spans,
    Arr.findFirst((span) => span.name === "loadProject"),
    Effect.fromOption,
  );
  const names = pipe(Rec.fromEntries(load.attributes), Rec.keys);

  expect(names).toStrictEqual(expect.arrayContaining([...LOAD_ATTRIBUTES]));
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.project.skips-only-real-no-check-directives */
const skipsOnlyRealNoCheckDirectives = Effect.gen(function* skipsOnlyRealNoCheckDirectives() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["src"],
    }),
    "src/plain.ts": 'export const bad: number = "s";\n',
    "src/line.ts": '// @ts-nocheck\nexport const bad: number = "s";\n',
    "src/reason.ts": '// @ts-nocheck: reason\nexport const bad: number = "s";\n',
    "src/triple.ts": '/// @ts-nocheck\nexport const bad: number = "s";\n',
    "src/nospace.ts": '//@ts-nocheck\nexport const bad: number = "s";\n',
    "src/lookalike.ts": '// @ts-nocheck-me\nexport const bad: number = "s";\n',
    "src/block.ts": '/* @ts-nocheck */\nexport const bad: number = "s";\n',
  });
  const config = files.join(root, "tsconfig.json");
  const workspace = yield* openWorkspace(root, MARKER);
  const found = yield* withProject(workspace)(config)((project) =>
    Effect.succeed(
      pipe(
        project.sourceFiles,
        Arr.map((file) => files.relative(root, file.fileName)),
      ),
    ),
  );

  expect(Option.getOrThrow(found)).toStrictEqual([
    "src/block.ts",
    "src/lookalike.ts",
    "src/plain.ts",
  ]);
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.project.no-project-without-files */
const returnsNoProjectWithoutFiles = Effect.gen(function* returnsNoProjectWithoutFiles() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["missing"],
    }),
  });
  const config = files.join(root, "tsconfig.json");
  const workspace = yield* openWorkspace(root, MARKER);
  const found = yield* withProject(workspace)(config)(() => Effect.succeed("worked"));

  expect(found).toStrictEqual(Option.none());
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.project.missing-config */
const returnsNoProjectForMissingConfig = Effect.gen(function* returnsNoProjectForMissingConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
  });
  const workspace = yield* openWorkspace(root, MARKER);
  const found = yield* withProject(workspace)(files.join(root, "missing.json"))(() =>
    Effect.succeed("worked"),
  );

  expect(found).toStrictEqual(Option.none());
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.project.broken-config */
const failsForBrokenConfig = Effect.gen(function* failsForBrokenConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": "{",
  });
  const workspace = yield* openWorkspace(root, MARKER);
  const exit = yield* Effect.exit(
    withProject(workspace)(files.join(root, "tsconfig.json"))(() => Effect.succeed("worked")),
  );

  expect(Exit.match(exit, { onFailure: () => "failed", onSuccess: () => "succeeded" })).toBe(
    "failed",
  );
}).pipe(Effect.scoped);

/** @hime5 repo-kit.project.project-boundary-test.lists-visible-config-files */
const listsVisibleConfigFiles = Effect.gen(function* listsVisibleConfigFiles() {
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    ".gitignore": "node_modules\n",
    "tsconfig.json": "{}\n",
    "packages/app/tsconfig.json": "{}\n",
    ".hidden/tsconfig.json": "{}\n",
    "dist/tsconfig.json": "{}\n",
    "coverage/tsconfig.json": "{}\n",
    "node_modules/dep/tsconfig.json": "{}\n",
  });
  const found = yield* listConfigFiles(root);

  expect(found).toStrictEqual([
    files.join(root, "packages/app/tsconfig.json"),
    files.join(root, "tsconfig.json"),
  ]);
});

/** @hime5 repo-kit.project.project-boundary-test.finds-mentioned-text */
const findsMentionedText = Effect.gen(function* findsMentionedText() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": "export const needle = 1;\n",
  });
  const workspace = yield* openWorkspace(root, MARKER);
  const config = files.join(root, "tsconfig.json");
  const found = yield* mentions("needle")(workspace.compiler)(config);
  const missing = yield* mentions("absent")(workspace.compiler)(config);
  const absentConfig = yield* mentions("needle")(workspace.compiler)(
    files.join(root, "missing.json"),
  );

  expect({ found, missing, absentConfig }).toStrictEqual({
    found: true,
    missing: false,
    absentConfig: false,
  });
}).pipe(Effect.scoped);

layer(fixtureLayer)("withProject", (it) => {
  it.effect(
    "records what loading a project cost on the span of the load",
    () => measuresOnItsOwnSpan,
  );

  it.effect(
    "skips only files whose leading comment is a real @ts-nocheck directive",
    () => skipsOnlyRealNoCheckDirectives,
  );

  it.effect(
    "returns no project when the tsconfig includes no file",
    () => returnsNoProjectWithoutFiles,
  );

  it.effect(
    "returns no project when the tsconfig does not exist",
    () => returnsNoProjectForMissingConfig,
  );

  it.effect("fails when the tsconfig cannot be parsed", () => failsForBrokenConfig);

  it.effect("lists visible config files in order", () => listsVisibleConfigFiles);

  it.effect("finds a needle in the files of a config", () => findsMentionedText);
});

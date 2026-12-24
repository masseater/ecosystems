import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, Schema, pipe } from "effect";
import type { Scope } from "effect";
import { expect } from "vite-plus/test";

import { openWorkspace } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { FixtureFiles, fixtureLayer, gitRepositoryWith } from "#/repository-fixtures.ts";

import { withRecordedProject } from "./project-inputs.ts";
import { recordedInputs } from "./recorded-files.ts";
import type { Recorded } from "./recorded-files.ts";
import { cachedResults } from "./result-cache.ts";

/** @hime5 repo-kit.test.changed-while-computing.settled */
const settled = Effect.sleep("20 millis");

/** @hime5 repo-kit.test.changed-while-computing.unit */
const UNIT = "unit";

/** @hime5 repo-kit.test.changed-while-computing.line */
const LINE = "\n";

/** @hime5 repo-kit.test.changed-while-computing.nothing */
const NOTHING = "-";

/** @hime5 repo-kit.test.changed-while-computing.fixture */
const FIXTURE: Readonly<Record<string, string>> = {
  ".gitignore": "node_modules/\n",
  "node_modules/.modules.yaml": "",
  "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  "package.json": '{ "name": "root", "private": true, "type": "module" }\n',
  "tsconfig.json": '{ "compilerOptions": { "module": "nodenext" }, "include": ["src"] }\n',
  "older.ts": "export const older = 1;\n",
  "src/read.ts": "export const read = 1;\n",
  "src/other.ts": "export const other = 1;\n",
};

/** @hime5 repo-kit.test.changed-while-computing.fixtures */
type Fixtures = FixtureFiles | RepositoryFiles;

/** @hime5 repo-kit.test.changed-while-computing.change */
type Change = (root: string) => Effect.Effect<void, never, Fixtures>;

/** @hime5 repo-kit.test.changed-while-computing.reading */
type Reading = (
  root: string,
  change: Effect.Effect<void, never, Fixtures>,
) => Effect.Effect<Recorded<string>, never, Fixtures | Scope.Scope>;

const readText =
  (name: string): Reading =>
  (root, change) =>
    recordedInputs(
      Effect.gen(function* read() {
        const files = yield* RepositoryFiles;
        const text = yield* files.readFile(files.join(root, name));
        return Option.getOrElse(text, () => NOTHING);
      }),
    ).pipe(Effect.tap(() => change));

const listFiles: Reading = (root, change) =>
  recordedInputs(
    Effect.gen(function* list() {
      const files = yield* RepositoryFiles;
      const listed = yield* files.listedFiles(root);
      return pipe(listed, Arr.join(LINE));
    }),
  ).pipe(Effect.tap(() => change));

const loadProgram: Reading = (root, change) =>
  Effect.gen(function* load() {
    const files = yield* RepositoryFiles;
    const workspace = yield* openWorkspace(root, "@marker");
    const { value, inputs } = yield* withRecordedProject(workspace)(
      files.join(root, "tsconfig.json"),
    )(({ sourceFiles }) =>
      Effect.succeed(
        pipe(
          sourceFiles,
          Arr.map(({ fileName }) => files.relative(root, fileName)),
          Arr.join(LINE),
        ),
      ).pipe(Effect.tap(() => change)),
    );
    return { value: Option.getOrElse(value, () => NOTHING), inputs };
  });

const written =
  (name: string, text: string): Change =>
  (root) =>
    Effect.gen(function* write() {
      const files = yield* RepositoryFiles;
      const fixtures = yield* FixtureFiles;
      yield* fixtures.writeFile(files.join(root, name), text);
    });

const removed =
  (name: string): Change =>
  (root) =>
    Effect.gen(function* remove() {
      const files = yield* RepositoryFiles;
      yield* files.removeFile(files.join(root, name));
    });

const moved =
  (from: string, to: string): Change =>
  (root) =>
    Effect.gen(function* move() {
      const files = yield* RepositoryFiles;
      yield* files.gitOutput(root, ["mv", "--force", from, to]);
    });

const answered = (
  root: string,
  reading: Reading,
  change: Change,
): Effect.Effect<readonly string[], never, Fixtures | Scope.Scope> =>
  cachedResults({ root, tool: "toy", salt: [], codec: Schema.String })([UNIT], () =>
    reading(root, change(root)).pipe(
      Effect.map(({ value, inputs }) => new Map([[UNIT, { result: value, inputs }]])),
    ),
  );

const unchanged: Change = () => Effect.void;

/** @hime5 repo-kit.test.changed-while-computing.cases */
const CASES: Readonly<Record<string, readonly [Reading, Change]>> = {
  "a file that was read is edited": [
    readText("src/read.ts"),
    written("src/read.ts", "export const read = 2;\n"),
  ],
  "a file that was read is removed": [readText("src/read.ts"), removed("src/read.ts")],
  "a file that was missing is moved in": [
    readText("src/late.ts"),
    moved("src/other.ts", "src/late.ts"),
  ],
  "a file is added to the list of git": [listFiles, written("src/late.ts", "export {};\n")],
  "a source file is edited after the program was loaded": [
    loadProgram,
    written("src/read.ts", "// @ts-nocheck\n"),
  ],
  "a source file is added after the program was loaded": [
    loadProgram,
    written("src/late.ts", "export {};\n"),
  ],
  "an older source file is moved in after the program was loaded": [
    loadProgram,
    moved("older.ts", "src/late.ts"),
  ],
  "a source file is removed after the program was loaded": [loadProgram, removed("src/other.ts")],
};

layer(fixtureLayer, { excludeTestServices: true })("a result that is out of date", (it) => {
  it.effect.each(Rec.toEntries(CASES))("is not kept when %s", ([, [reading, change]]) =>
    Effect.gen(function* body() {
      const root = yield* gitRepositoryWith(FIXTURE);
      yield* settled;
      yield* answered(root, reading, change);
      yield* settled;
      const cached = yield* answered(root, reading, unchanged);
      const fresh = yield* reading(root, Effect.void);

      expect(cached).toStrictEqual([fresh.value]);
    }),
  );
});

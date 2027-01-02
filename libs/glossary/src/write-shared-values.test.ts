import { Array as Arr, Record as Rec, pipe } from "effect";
import { minimatch } from "minimatch";
import { describe, expect, test } from "vite-plus/test";

import { SCRIPT_EXTENSION, SCRIPT_EXTENSIONS, TEST_FILE_MARKER } from "./glossary.ts";

/** @hime5 glossary.test.write-shared-values.include-solutions */
const INCLUDE_SOLUTIONS = {
  correct: pipe(
    SCRIPT_EXTENSIONS,
    Arr.map((extension) => `src/**/*${TEST_FILE_MARKER}${extension}`),
  ),
  handWritten: ["src/**/*.test.ts"],
};

/** @hime5 glossary.test.write-shared-values.test-files */
const TEST_FILES = pipe(
  Rec.values(SCRIPT_EXTENSION),
  Arr.map((extension) => `src/case${TEST_FILE_MARKER}${extension}`),
);

/** @hime5 glossary.test.write-shared-values.other-files */
const OTHER_FILES = ["src/a.ts", "src/fixture.test.json"];

const selected =
  (include: readonly string[]) =>
  (files: readonly string[]): readonly string[] =>
    pipe(
      files,
      Arr.filter((file) =>
        pipe(
          include,
          Arr.some((glob) => minimatch(file, glob)),
        ),
      ),
    );

describe("skill task: write-shared-values", () => {
  test("the include built from the glossary selects every test file and nothing else", () => {
    expect(selected(INCLUDE_SOLUTIONS.correct)([...TEST_FILES, ...OTHER_FILES])).toStrictEqual(
      TEST_FILES,
    );
  });

  test("a hand-written include misses test files with other extensions", () => {
    expect(selected(INCLUDE_SOLUTIONS.handWritten)(TEST_FILES)).not.toStrictEqual(TEST_FILES);
  });
});

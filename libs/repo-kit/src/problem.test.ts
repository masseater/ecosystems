import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Schema, String as Str, pipe } from "effect";
import { isIdentifier } from "tsrs/ast/is";
import { expect, test } from "vite-plus/test";

import { openWorkspace, withProject } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";
import { descendantsOf } from "#/syntax.ts";

import {
  describeFinding,
  formatProblem,
  problemAt,
  problemAtPosition,
  problemInFile,
  problemsCodec,
  sortProblems,
} from "./problem.ts";

/** @hime5 repo-kit.test.problem.near-position */
const NEAR_POSITION = { line: 3, column: 4 };

/** @hime5 repo-kit.test.problem.relative-root */
const RELATIVE_ROOT = "C:/repo/";

const relative = (file: string): string => Str.replace(RELATIVE_ROOT, "")(file);

test("builds problems at a position and at the start of a file", () => {
  const atPosition = problemAtPosition("owned-literal")("libs/a.ts", NEAR_POSITION, "bad");
  const inFile = problemInFile("owned-literal")("libs/a.ts", "bad");
  const expectedAtPosition = {
    file: "libs/a.ts",
    ...NEAR_POSITION,
    rule: "owned-literal",
    message: "bad",
  };
  const expectedInFile = {
    file: "libs/a.ts",
    line: 1,
    column: 1,
    rule: "owned-literal",
    message: "bad",
  };

  expect({ atPosition, inFile }).toStrictEqual({
    atPosition: expectedAtPosition,
    inFile: expectedInFile,
  });
});

test("sorts problems by location and removes exact duplicates", () => {
  const later = { file: "b.ts", line: 1, column: 1, rule: "b-rule", message: "m" };
  const sameFile = { file: "a.ts", line: 2, column: 1, rule: "a-rule", message: "m" };
  const first = { file: "a.ts", line: 1, column: 2, rule: "a-rule", message: "m" };
  const sorted = sortProblems([later, sameFile, first, first]);

  expect({ sorted, empty: sortProblems([]) }).toStrictEqual({
    sorted: [first, sameFile, later],
    empty: [],
  });
});

test("describes and formats problems with a relative path", () => {
  const problem = {
    file: "C:/repo/libs/a.ts",
    ...NEAR_POSITION,
    rule: "owned-literal",
    message: "bad",
  };
  const described = describeFinding(problem);
  const formatted = formatProblem(relative)(problem);

  expect({ described, formatted }).toStrictEqual({
    described: "[owned-literal] bad",
    formatted: "libs/a.ts:3:4 [owned-literal] bad",
  });
});

/** @hime5 repo-kit.test.problem.sample-problem */
const SAMPLE_PROBLEM = {
  file: "libs/a.ts",
  line: 1,
  column: 1,
  rule: "owned-literal",
  message: "bad",
};

/** @hime5 repo-kit.test.problem.valid-json */
const VALID_JSON =
  '[{"file":"libs/a.ts","line":1,"column":1,"rule":"owned-literal","message":"bad"}]';

/** @hime5 repo-kit.test.problem.uppercase-rule-json */
const UPPERCASE_RULE_JSON =
  '[{"file":"libs/a.ts","line":1,"column":1,"rule":"OwnedLiteral","message":"bad"}]';

/** @hime5 repo-kit.test.problem.fractional-line-json */
const FRACTIONAL_LINE_JSON =
  '[{"file":"libs/a.ts","line":1.5,"column":1,"rule":"owned-literal","message":"bad"}]';

test("problemsCodec decodes valid problems and rejects invalid ones", () => {
  const codec = problemsCodec();
  const decode = Schema.decodeUnknownOption(codec);
  const encode = Schema.encodeOption(codec);
  const decoded = decode(VALID_JSON);
  const invalidRule = decode(UPPERCASE_RULE_JSON);
  const invalidLine = decode(FRACTIONAL_LINE_JSON);
  const encoded = encode([SAMPLE_PROBLEM]);

  expect({ decoded, invalidRule, invalidLine, encoded }).toStrictEqual({
    decoded: Option.some([SAMPLE_PROBLEM]),
    invalidRule: Option.none(),
    invalidLine: Option.none(),
    encoded: Option.some(VALID_JSON),
  });
});

/** @hime5 repo-kit.test.problem.problem-at-node */
const locatesProblemAtNode = Effect.gen(function* locatesProblemAtNode() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": '{"name":"fixture"}\n',
    "tsconfig.json": '{"compilerOptions":{"module":"nodenext","noEmit":true},"include":["src"]}\n',
    "src/main.ts": "const value = 1;\n",
  });
  const workspace = yield* openWorkspace(root, "@marker");
  const config = files.join(root, "tsconfig.json");
  const observed = yield* withProject(workspace)(config)((project) => {
    const sourceFile = Option.getOrThrow(
      Arr.findFirst(project.sourceFiles, (file) => Str.endsWith("/src/main.ts")(file.fileName)),
    );
    const identifier = Option.getOrThrow(
      Arr.findFirst(
        descendantsOf(sourceFile),
        (node) => isIdentifier(node) && node.text === "value",
      ),
    );
    return Effect.succeed({
      file: sourceFile.fileName,
      problem: problemAt({ rule: "a-rule", message: "bad" })(identifier),
    });
  });
  const result = Option.getOrThrow(observed);
  const expectedFile = pipe(result.file, Str.endsWith("/src/main.ts"));

  expect({ problem: result.problem, matchesSource: expectedFile }).toStrictEqual({
    problem: {
      file: result.file,
      line: 1,
      column: 7,
      rule: "a-rule",
      message: "bad",
    },
    matchesSource: true,
  });
}).pipe(Effect.scoped);

layer(fixtureLayer)("problemAt", (it) => {
  it.effect("takes the file and position from the node", () => locatesProblemAtNode);
});

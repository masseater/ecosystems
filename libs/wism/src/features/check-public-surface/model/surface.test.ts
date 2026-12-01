import { Array as Arr, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { workspace } from "#/entities/kind/index.ts";
import { makeLayout } from "#/entities/layout/index.ts";
import type { GraphUse } from "#/shared/config/index.ts";
import type { Finding } from "#/shared/lib/finding.ts";

import { FOLD_API, checkSurface } from "./surface.ts";

const FILES: readonly string[] = [
  "apps/fushi/package.json",
  "apps/fushi/src/app/index.ts",
  "apps/fushi/src/pages/import/index.ts",
  "apps/fushi/src/pages/import/ui/import-page.tsx",
  "apps/fushi/src/pages/home/index.ts",
  "apps/fushi/src/pages/home/ui/home-page.tsx",
  "apps/fushi/src/features/import-songs/index.ts",
  "apps/fushi/src/features/import-songs/ui/drop-zone.tsx",
  "apps/fushi/src/features/import-songs/ui/import-results.tsx",
  "apps/fushi/src/features/import-songs/ui/judge-link.tsx",
  "apps/fushi/src/shared/lib/text.ts",
  "libs/msch/package.json",
  "libs/msch/src/app/index.ts",
  "libs/msch/src/entities/workspace/index.ts",
  "libs/msch/src/entities/workspace/model/task.ts",
  "libs/msch/src/features/check-repository-layout/index.ts",
  "libs/msch/src/features/check-repository-layout/model/hidden-verify.ts",
  "libs/msch/src/features/check-workflows/index.ts",
  "libs/msch/src/features/check-workflows/model/verify-job.ts",
  "libs/msch/src/features/read-workspaces/index.ts",
  "libs/msch/src/features/read-workspaces/model/read.ts",
  "libs/msch/src/shared/lib/text.ts",
];

const layout = makeLayout([workspace()])(FILES);

const IMPORT_SONGS = "apps/fushi/src/features/import-songs/index.ts";
const WORKSPACE = "libs/msch/src/entities/workspace/index.ts";
const IMPORT_PAGE = "apps/fushi/src/pages/import/ui/import-page.tsx";
const HIDDEN_VERIFY = "libs/msch/src/features/check-repository-layout/model/hidden-verify.ts";
const VERIFY_JOB = "libs/msch/src/features/check-workflows/model/verify-job.ts";
const READ = "libs/msch/src/features/read-workspaces/model/read.ts";

interface Site {
  readonly from: string;
  readonly declaration: string;
  readonly target: string;
}

const site = (from: string, declaration: string, target: string): Site => ({
  from,
  declaration,
  target,
});

const touch = (where: Site, name: string, more: Partial<GraphUse> = {}): GraphUse => ({
  ...where,
  name,
  typeOnly: false,
  line: 3,
  column: 9,
  ...more,
});

const HIDDEN = site(HIDDEN_VERIFY, "hiddenVerify", WORKSPACE);
const JOB = site(VERIFY_JOB, "verifyJob", WORKSPACE);
const READER = site(READ, "readWorkspaces", WORKSPACE);
const PAGE_TEST = site("apps/fushi/src/pages/import/ui/import-page.test.tsx", "t", IMPORT_SONGS);
const PAGE_SUPPORT = site(
  "apps/fushi/src/pages/import/ui/opened.test.support.ts",
  "t",
  IMPORT_SONGS,
);
const DROP_ZONE = site(
  "apps/fushi/src/features/import-songs/ui/drop-zone.tsx",
  "DropZone",
  IMPORT_SONGS,
);
const PAGE = site(IMPORT_PAGE, "ImportPage", IMPORT_SONGS);
const PAGE_TO_TEXT = site(IMPORT_PAGE, "ImportPage", "apps/fushi/src/shared/lib/text.ts");
const PAGE_TO_DROP_ZONE = site(
  IMPORT_PAGE,
  "ImportPage",
  "apps/fushi/src/features/import-songs/ui/drop-zone.tsx",
);
const PAGE_TO_JUDGE_LINK = site(
  IMPORT_PAGE,
  "ImportPage",
  "apps/fushi/src/features/import-songs/ui/judge-link.tsx",
);
const HIDDEN_FIRST = site(HIDDEN_VERIFY, "first", WORKSPACE);
const HIDDEN_SECOND = site(HIDDEN_VERIFY, "second", WORKSPACE);
const SUMMARY = site(IMPORT_PAGE, "ImportSummary", IMPORT_SONGS);
const REEXPORT = site("libs/msch/src/app/index.ts", "<export>", WORKSPACE);

const check = (uses: readonly GraphUse[]): readonly Finding[] => checkSurface(uses)(layout);

const rules = (uses: readonly GraphUse[]): readonly string[] =>
  pipe(
    check(uses),
    Arr.map(({ rule }) => rule),
  );

const importPage = [
  touch(PAGE, "DropZone"),
  touch(PAGE, "ImportResults"),
  touch(PAGE, "JudgeLink"),
];

const hiddenVerify = [touch(HIDDEN, "VERIFY_TASK"), touch(HIDDEN, "definesTask")];

const verifyJob = [touch(JOB, "VERIFY_TASK"), touch(JOB, "definesTask")];

test("proposes one API when several declarations combine the same exports", () => {
  expect(check([...hiddenVerify, ...verifyJob, touch(READER, "workspaceOf")])).toStrictEqual([
    {
      path: HIDDEN_VERIFY,
      line: 3,
      column: 9,
      rule: FOLD_API,
      message:
        "hiddenVerify and verifyJob combine VERIFY_TASK and definesTask of entities/workspace and nothing else uses them. Fold the combination into one API of entities/workspace, which removes 1 public export, then rename entities/workspace and its remaining exports (workspaceOf) for what it exposes after folding.",
    },
    {
      path: VERIFY_JOB,
      line: 3,
      column: 9,
      rule: FOLD_API,
      message:
        "hiddenVerify and verifyJob combine VERIFY_TASK and definesTask of entities/workspace and nothing else uses them. Fold the combination into one API of entities/workspace, which removes 1 public export, then rename entities/workspace and its remaining exports (workspaceOf) for what it exposes after folding.",
    },
  ]);
});

test("leaves one declaration alone when other slices also use the slice", () => {
  expect(rules([...hiddenVerify, touch(READER, "workspaceOf")])).toStrictEqual([]);
});

test("leaves a slice alone when two slices use it differently", () => {
  expect(
    rules([
      touch(HIDDEN, "VERIFY_TASK"),
      touch(HIDDEN, "definesTask"),
      touch(JOB, "definesTask"),
      touch(JOB, "workspaceOf"),
    ]),
  ).toStrictEqual([]);
});

test("does not fold exports that another declaration uses alone", () => {
  expect(rules([...hiddenVerify, ...verifyJob, touch(READER, "definesTask")])).toStrictEqual([]);
});

test("does not propose anything for a single used export", () => {
  expect(rules([touch(PAGE, "DropZone")])).toStrictEqual([]);
});

test("ignores type-only uses, test files and uses inside the slice", () => {
  expect(
    rules([
      touch(PAGE, "DropZone"),
      touch(PAGE, "ImportResults", { typeOnly: true }),
      touch(PAGE_TEST, "JudgeLink"),
      touch(PAGE_SUPPORT, "JudgeLink"),
      touch(DROP_ZONE, "JudgeLink"),
    ]),
  ).toStrictEqual([]);
});

test("ignores imports that do not reach a slice entry file", () => {
  expect(
    rules([
      touch(PAGE_TO_TEXT, "a"),
      touch(PAGE_TO_TEXT, "b"),
      touch(PAGE_TO_DROP_ZONE, "c"),
      touch(PAGE_TO_JUDGE_LINK, "d"),
    ]),
  ).toStrictEqual([]);
});

test("counts a namespace import as using every export", () => {
  expect(rules([...hiddenVerify, ...verifyJob, touch(READER, "*")])).toStrictEqual([]);
});

test("tells declarations of one file apart", () => {
  expect(
    rules([
      touch(HIDDEN_FIRST, "VERIFY_TASK"),
      touch(HIDDEN_SECOND, "definesTask"),
      touch(JOB, "VERIFY_TASK"),
      touch(JOB, "definesTask"),
    ]),
  ).toStrictEqual([]);
});

test("leaves a slice that one page uses through a single declaration alone", () => {
  expect(rules(importPage)).toStrictEqual([]);
});

test("proposes one API when two declarations of one page combine the same exports", () => {
  expect(
    rules([
      ...importPage,
      touch(SUMMARY, "DropZone"),
      touch(SUMMARY, "ImportResults"),
      touch(SUMMARY, "JudgeLink"),
    ]),
  ).toStrictEqual([FOLD_API, FOLD_API]);
});

test("does not treat a re-export as a declaration that combines exports", () => {
  expect(
    rules([
      touch(REEXPORT, "VERIFY_TASK"),
      touch(REEXPORT, "definesTask"),
      ...verifyJob,
      touch(HIDDEN, "VERIFY_TASK"),
      touch(HIDDEN, "definesTask"),
    ]),
  ).toStrictEqual([]);
  expect(
    rules([
      touch(REEXPORT, "VERIFY_TASK"),
      touch(REEXPORT, "definesTask"),
      touch(REEXPORT, "workspaceOf"),
      ...verifyJob,
    ]),
  ).toStrictEqual([]);
});

test("names the remaining exports only while the list stays short", () => {
  const rest = pipe(
    ["a", "b", "c", "d", "e"],
    Arr.map((name) => touch(READER, name)),
  );
  const [message] = pipe(
    check([...hiddenVerify, ...verifyJob, ...rest]),
    Arr.map(({ message: text }) => text),
  );
  expect(message).toContain("rename entities/workspace and its 5 remaining exports for what");
});

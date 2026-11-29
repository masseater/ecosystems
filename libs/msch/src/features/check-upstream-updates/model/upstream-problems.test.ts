import { layer } from "@effect/vitest";
import { Array as Arr, Effect, pipe } from "effect";
import { expect } from "vite-plus/test";

import { sortProblems } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { fixtureLayer, gitRepositoryWith } from "#/shared/lib/repository.test.support.ts";

import { checkUpstreamRecords } from "./upstream-problems.ts";

const manifest = (upstream: Readonly<Record<string, unknown>>): string =>
  `${JSON.stringify({ name: "x", upstream }, undefined, 2)}\n`;

const record = { reviewed: "1.7.12", verdict: "adopted", reason: "Fixtures come from it." };

const flagsRecordsThatCannotBeLookedUp = Effect.gen(function* flagsRecordsThatCannotBeLookedUp() {
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    "libs/ok/package.json": manifest({
      "github:rhysd/actionlint": record,
      "npm:@feature-sliced/steiger-plugin": record,
      "crate:zizmor": record,
    }),
    "libs/bad/package.json": manifest({
      "https://example.com/tool": record,
      "npm:markdownlint": { ...record, reviewed: "v0.42.2" },
      "github:betterleaks/betterleaks": { ...record, verdict: "ignored" },
      "npm:steiger": { reviewed: "0.10.0", verdict: "skipped", reason: "" },
    }),
    "libs/none/package.json": '{ "name": "none" }\n',
  });
  const problems = yield* checkUpstreamRecords(root);
  expect(
    pipe(
      sortProblems(problems),
      Arr.map(({ file, line, rule }) => `${files.relative(root, file)}:${String(line)} ${rule}`),
    ),
  ).toStrictEqual([
    "libs/bad/package.json:4 upstream-record",
    "libs/bad/package.json:9 upstream-record",
    "libs/bad/package.json:14 upstream-record",
    "libs/bad/package.json:19 upstream-record",
  ]);
});

layer(fixtureLayer)("every upstream record can be looked up", (it) => {
  it.effect(
    "flags a record that msch-upstream cannot read",
    () => flagsRecordsThatCannotBeLookedUp,
  );
});

import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { writeSite } from "./index.ts";

/** @hime5 calduren.site.test.skill-tasks.services */
const services = Layer.mergeAll(nodeFileSystem, nodePath);

/** @hime5 calduren.site.test.skill-tasks.problem */
const PROBLEM = {
  build: "does not build",
  pages: "a page is missing from the site",
  group: "the sidebar has no group heading",
  link: "the first page does not link to the steps",
} as const;

type Problem = (typeof PROBLEM)[keyof typeof PROBLEM];

/** @hime5 calduren.site.test.skill-tasks.site */
interface Site {
  readonly names: readonly string[];
  readonly index: string;
}

/** @hime5 calduren.site.test.skill-tasks.checks */
const CHECKS: readonly { readonly problem: Problem; readonly fails: (site: Site) => boolean }[] = [
  {
    problem: PROBLEM.pages,
    fails: ({ names }) => !Arr.contains(names, "steps.html"),
  },
  { problem: PROBLEM.group, fails: ({ index }) => !Str.includes("<h2>Work</h2>")(index) },
  {
    problem: PROBLEM.link,
    fails: ({ index }) => !Str.includes('<a href="steps.html">the steps</a>')(index),
  },
];

const siteOf = Effect.fn(function* siteOf(name: string) {
  const fs = yield* FileSystem.FileSystem;
  const out = yield* fs.makeTempDirectoryScoped({ prefix: "calduren-skill-" });
  const folder = new URL("../../tests/skills/build-document/", import.meta.url).pathname;
  const written = yield* writeSite(`${folder}${name}.txt`, out);
  const index = yield* fs.readFileString(written.file_path);
  return { names: Rec.keys(written.files), index } satisfies Site;
});

const grade = (
  name: string,
): Effect.Effect<readonly Problem[], never, Layer.Success<typeof services>> =>
  siteOf(name).pipe(
    Effect.scoped,
    Effect.match({
      onFailure: (): readonly Problem[] => [PROBLEM.build],
      onSuccess: (site) =>
        pipe(
          CHECKS,
          Arr.filter((check) => check.fails(site)),
          Arr.map((check) => check.problem),
        ),
    }),
  );

layer(services)("skill task: build-document", (test) => {
  test.effect("the handbook written as the skill says meets the task", () =>
    Effect.gen(function* correct() {
      const problems = yield* grade("correct");

      expect(problems).toStrictEqual([]);
    }),
  );

  test.effect("an outline that leaves out a linked page does not build", () =>
    Effect.gen(function* unlisted() {
      const problems = yield* grade("unlisted-page");

      expect(problems).toStrictEqual([PROBLEM.build]);
    }),
  );

  test.effect("an outline without the group is reported", () =>
    Effect.gen(function* ungrouped() {
      const problems = yield* grade("no-group");

      expect(problems).toStrictEqual([PROBLEM.group]);
    }),
  );
});

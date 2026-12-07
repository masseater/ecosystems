import { sortProblems } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Effect } from "effect";
import { Command } from "effect/cli";

import { failWhenAny, reportProblems } from "#/shared/lib/output.ts";

import { checkPackageVersions } from "./model/package-versions.ts";

const unbumped = Effect.fn("unbumped")(function* unbumped() {
  const files = yield* RepositoryFiles;
  const root = files.resolve(".");
  const found = yield* checkPackageVersions(root);
  const problems = sortProblems(found);
  yield* reportProblems(root, { problems, json: false });
  return yield* failWhenAny(problems.length);
});

/** @internal */
export const unbumpedCommand = Command.make("unbumped", {}, unbumped).pipe(
  Command.withDescription("Reports a changed workspace whose version is not above the base"),
);

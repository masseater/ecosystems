import { Array as Arr, Effect, Option, pipe } from "effect";

import { baseRevision } from "#/shared/lib/base-revision.ts";
import type { Problem, RuleName } from "#/shared/lib/problem.ts";
import { problemInFile } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

const RULE: RuleName = "owner-principle-changed";
const PRINCIPLE_FILE = /(?:^|\/)skills\/principle-[^/]+\//u;
const TRAILER = /^Owner-Said:[ \t]*\S/mu;

const MESSAGE =
  'changes a principle. Only the owner changes a principle: change it in a session the owner opened with /do-principle, and add the trailer "Owner-Said: <the owner\'s words>" to a commit of the branch. When the change only records a fact at odds with the principle, write it to maintenance/lessons.md instead.';

const quotesOwner = Effect.fn("quotesOwner")(function* quotesOwner(root: string, base: string) {
  const files = yield* RepositoryFiles;
  const messages = yield* files.commitMessages(root, base);
  return pipe(
    messages,
    Arr.some((commit) => TRAILER.test(commit)),
  );
});

/** @internal */
export const checkOwnerPrinciples = Effect.fn("checkOwnerPrinciples")(
  function* checkOwnerPrinciples(root: string) {
    const files = yield* RepositoryFiles;
    const base = yield* baseRevision(root);
    if (Option.isNone(base)) {
      return [];
    }
    const changed = pipe(
      yield* files.changedFiles(root, base.value),
      Arr.filter((name) => PRINCIPLE_FILE.test(name)),
    );
    if (!Arr.isReadonlyArrayNonEmpty(changed) || (yield* quotesOwner(root, base.value))) {
      return [];
    }
    return pipe(
      changed,
      Arr.map((name): Problem => problemInFile(RULE)(files.join(root, name), MESSAGE)),
    );
  },
);

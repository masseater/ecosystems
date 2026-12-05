import { matcher } from "@masseater.dev/path-kit";
import { Array as Arr, Effect, Option, Predicate, String as Str, pipe } from "effect";

import type { Problem, RuleName } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { problemAtIndex } from "#/shared/lib/text-position.ts";

import { listOf, sectionOf } from "./config-sections.ts";
import type { FinalConfig } from "./config-sections.ts";
import { BUILT_ALLOWANCES } from "./repository-text.ts";

const RULE: RuleName = "unused-proper-noun";
const MARKDOWN = "**/*.md";
const START = 0;
const READ_CONCURRENCY = 16;

const properNounsOf = (textlint: unknown): readonly string[] =>
  pipe(
    listOf(sectionOf(sectionOf(sectionOf(textlint)["filters"])["allowlist"])["allow"]),
    Arr.filter(Predicate.isString),
    Arr.filter((entry) => !Arr.contains(BUILT_ALLOWANCES, entry)),
  );

const checkedFiles = (textlint: unknown, listed: readonly string[]): readonly string[] => {
  const section = sectionOf(textlint);
  const ignored = matcher(pipe(listOf(section["ignores"]), Arr.filter(Predicate.isString)));
  const markdown = matcher([MARKDOWN]);
  const sources = matcher(
    pipe(
      listOf(section["sources"]),
      Arr.flatMap((source) => listOf(sectionOf(source)["files"])),
      Arr.filter(Predicate.isString),
    ),
  );
  return pipe(
    listed,
    Arr.filter((name) => (markdown(name) && !ignored(name)) || sources(name)),
  );
};

/**
 * Finds each proper noun passed to repositoryConfig's textlint option that no checked text contains. Such a noun lets nothing through and was usually copied from another repository.
 * @internal
 */
export const unusedProperNouns = Effect.fn("unusedProperNouns")(function* unusedProperNouns(
  root: string,
  file: string,
  source: string,
  config: FinalConfig,
) {
  const nouns = properNounsOf(config.textlint);
  if (Arr.isReadonlyArrayEmpty(nouns)) {
    return [];
  }
  const files = yield* RepositoryFiles;
  const listed = yield* files.listedFiles(root);
  const texts = yield* Effect.forEach(
    checkedFiles(config.textlint, listed),
    (name) => files.readFile(files.join(root, name)),
    { concurrency: READ_CONCURRENCY },
  );
  const found = Arr.getSomes(texts);
  const at = problemAtIndex(RULE)(file, source);
  return pipe(
    nouns,
    Arr.filter((noun) => !Arr.some(found, Str.includes(noun))),
    Arr.map((noun): Problem =>
      at(
        Option.getOrElse(Str.indexOf(`"${noun}"`)(source), () => START),
        `The proper noun "${noun}" is in textlint.properNouns, but no text the Japanese checks read contains it, so it lets nothing through. Remove it.`,
      ),
    ),
  );
});

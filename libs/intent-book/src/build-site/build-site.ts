import { Array as Arr, Boolean as Bool, Effect, Option, Schema, pipe } from "effect";

import type { Book } from "#/book/index.ts";
import type { SiteFile } from "#/site-file.ts";

import { ASSET_FILES } from "./assets.ts";
import { landingPage } from "./pages.ts";
import { renderBook } from "./render-book.ts";
import { searchIndexFile } from "./search-index.ts";

const taggedError = Schema.TaggedError;

export class SamePathError extends taggedError<SamePathError, { readonly brand: unique symbol }>()(
  "SamePathError",
  { path: Schema.String, reason: Schema.String },
) {}

/** @hime5 intent-book.build-site.render-concurrency */
const RENDER_CONCURRENCY = 8;

const landingFiles = (input: {
  readonly books: readonly Book[];
  readonly base: string;
  readonly landing: boolean;
}): readonly SiteFile[] =>
  Bool.match(input.landing, {
    onTrue: () => [{ path: "index.html", content: landingPage(input) }],
    onFalse: () => [],
  });

const requireOwnPaths = Effect.fn(function* requireOwnPaths(files: readonly SiteFile[]) {
  const seen = new Set<string>();
  const again = pipe(
    files,
    Arr.findFirst(({ path }) => {
      const known = seen.has(path);
      seen.add(path);
      return known;
    }),
  );
  if (Option.isSome(again)) {
    return yield* SamePathError.make({
      path: again.value.path,
      reason:
        "two pages would be written to this file; two packages have this name, or a skill has a Markdown file and a nested skill of the same name",
    });
  }
  return files;
});

export const buildSite = Effect.fn(function* buildSite(input: {
  readonly books: readonly Book[];
  readonly base: string;
  readonly landing: boolean;
}) {
  const built = yield* Effect.forEach(
    input.books,
    (book) => renderBook({ books: input.books, book, base: input.base }),
    { concurrency: RENDER_CONCURRENCY },
  );
  const entries = pipe(
    built,
    Arr.flatMap((part) => part.entries),
  );
  const search = yield* searchIndexFile(entries);
  const books = pipe(
    built,
    Arr.flatMap((part) => part.files),
  );
  const files: readonly SiteFile[] = [...books, ...landingFiles(input), ...ASSET_FILES, search];
  return yield* requireOwnPaths(files);
});

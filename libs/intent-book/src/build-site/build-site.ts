import { Array as Arr, Boolean as Bool, Effect, pipe } from "effect";

import type { Book } from "#/book/index.ts";
import type { SiteFile } from "#/site-file.ts";

import { ASSET_FILES } from "./assets.ts";
import { landingPage } from "./pages.ts";
import { renderBook } from "./render-book.ts";
import { searchIndexFile } from "./search-index.ts";

/**
 * How many books are rendered at the same time.
 * @hime5 intent-book.build-site.render-concurrency
 */
const RENDER_CONCURRENCY = 8;

/** Landing page listing every book, when the site asks for one. */
const landingFiles = (input: {
  readonly books: readonly Book[];
  readonly base: string;
  readonly landing: boolean;
}): readonly SiteFile[] =>
  Bool.match(input.landing, {
    onTrue: () => [{ path: "index.html", content: landingPage(input) }],
    onFalse: () => [],
  });

/**
 * Renders every book and gathers their pages, the landing page, static assets and the search index
 * into the files of the site.
 */
export const buildSite = Effect.fn("buildSite")(function* buildSite(input: {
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
  return files;
});

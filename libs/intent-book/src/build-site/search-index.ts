import { Effect, Schema, String as Str } from "effect";

import type { SiteFile } from "#/site-file.ts";

import { INDEX_PATH } from "./asset-paths.ts";

/** One searchable page in the site's search index, with its title, book, URL and text. */
const SearchEntry = Schema.Struct({
  title: Schema.String,
  name: Schema.String,
  book: Schema.String,
  url: Schema.String,
  text: Schema.String,
});

/** One searchable page as written to the search index. */
export type SearchEntryData = typeof SearchEntry.Type;

/**
 * Offset where the indexed text of a page begins.
 * @hime5 intent-book.search-index.search-text-start
 */
const SEARCH_TEXT_START = 0;

/**
 * Maximum characters of a page kept in the search index, so the index stays small.
 * @hime5 intent-book.search-index.search-text-limit
 */
const SEARCH_TEXT_LIMIT = 6000;

/** Serializes the search entries into the JSON the browser search loads. */
const encodeEntries = Schema.encodeEffect(Schema.fromJsonString(Schema.Array(SearchEntry)));

/** Text a page is found by: its lead followed by its body, cut to the index limit. */
export const searchText = (input: { readonly lead: string; readonly body: string }): string =>
  Str.slice(SEARCH_TEXT_START, SEARCH_TEXT_LIMIT)(`${input.lead} ${input.body}`);

/** JSON file holding the search entries of the whole site. */
export const searchIndexFile = (
  entries: readonly SearchEntryData[],
): Effect.Effect<SiteFile, Schema.SchemaError> =>
  Effect.map(encodeEntries(entries), (content) => ({ path: INDEX_PATH, content }));

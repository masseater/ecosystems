import { Effect, Schema } from "effect";

import type { SiteFile } from "#/site-file.ts";

import { INDEX_PATH } from "./asset-paths.ts";

/** @hime5 intent-book.search-index.search-entry-schema */
const SearchEntry = Schema.Struct({
  title: Schema.String,
  name: Schema.String,
  book: Schema.String,
  url: Schema.String,
  text: Schema.String,
});

export type SearchEntryData = typeof SearchEntry.Type;

const encodeEntries = Schema.encodeEffect(Schema.fromJsonString(Schema.Array(SearchEntry)));

export const searchText = (input: { readonly lead: string; readonly body: string }): string =>
  `${input.lead} ${input.body}`;

export const searchIndexFile = (
  entries: readonly SearchEntryData[],
): Effect.Effect<SiteFile, Schema.SchemaError> =>
  Effect.map(encodeEntries(entries), (content) => ({ path: INDEX_PATH, content }));

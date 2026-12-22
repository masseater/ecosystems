import { Schema } from "effect";

/** @hime5 calduren.vocabulary.page */
export interface Page {
  readonly title: string;
  readonly file: string;
  readonly pages?: readonly Page[];
}

/** @hime5 calduren.vocabulary.page-schema */
const PageSchema: Schema.Codec<Page> = Schema.Struct({
  title: Schema.NonEmptyString,
  file: Schema.NonEmptyString.annotate({
    description: "path from the folder of the outline: .md for pages, .html for slides",
  }),
  pages: Schema.optionalKey(
    Schema.suspend((): Schema.Codec<readonly Page[]> => Schema.Array(PageSchema)),
  ),
}).annotate({ identifier: "Page" });

/** @hime5 calduren.vocabulary.group-schema */
const GroupSchema = Schema.Struct({
  title: Schema.optionalKey(Schema.NonEmptyString),
  pages: Schema.NonEmptyArray(PageSchema),
});

/** @hime5 calduren.vocabulary.outline-schema */
export const OutlineSchema = Schema.Struct({
  title: Schema.NonEmptyString,
  groups: Schema.NonEmptyArray(GroupSchema),
});

export type Outline = typeof OutlineSchema.Type;

export const outline = (written: Outline): Outline => written;

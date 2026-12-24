import { Array as Arr, Effect, FileSystem, Option, Path, pipe } from "effect";

import { requireFile } from "#/document/index.ts";
import type { Contents } from "#/outline/index.ts";
import type { Page as Listed } from "#/vocabulary/index.ts";

import { requireLanguages } from "./code-languages.ts";
import { outlineOf } from "./headings.ts";
import type { PageHeadings } from "./headings.ts";
import { plainText } from "./inline.ts";
import type { Block } from "./lines.ts";
import { parseMarkdown, splitTitle } from "./markdown.ts";
import { resolveLinks } from "./resolve.ts";
import type { Linkable, Place, Resolved } from "./resolve.ts";

/** @hime5 calduren.site.read-pages.sequential */
const sequential = { concurrency: 1 } as const;

/** @hime5 calduren.site.read-pages.flat */
export interface Flat {
  readonly entry: Listed;
  readonly file: string;
  readonly trail: readonly string[];
}

/** @hime5 calduren.site.read-pages.read */
interface Read extends Flat {
  readonly title: string;
  readonly titleId: Option.Option<string>;
  readonly body: readonly Block[];
  readonly headings: PageHeadings;
}

/** @hime5 calduren.site.read-pages.linked */
export interface Linked extends Read {
  readonly links: readonly Resolved[];
}

const titleOf = (heading: Block): string => {
  if (heading.type === "heading") {
    return plainText(heading.content);
  }
  return "";
};

const readPage = Effect.fn(function* readPage(contents: Contents, page: Flat) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const source = page.entry.file;
  const file = yield* requireFile(
    path.join(contents.dir, source),
    `${contents.name} lists ${source}, which does not exist`,
  );
  const text = yield* fs.readFileString(file);
  const blocks = yield* requireLanguages(source, parseMarkdown(text));
  const { title, body } = splitTitle(blocks);
  const headings = outlineOf(blocks);
  const { idOf } = headings;
  return {
    ...page,
    title: Option.match(title, { onNone: () => page.entry.title, onSome: titleOf }),
    titleId: pipe(title, Option.flatMap(idOf)),
    body,
    headings,
  } satisfies Read;
});

const linkedPages = Effect.fn(function* linkedPages(contents: Contents, pages: readonly Read[]) {
  const path = yield* Path.Path;
  const bySource: ReadonlyMap<string, Linkable> = new Map(
    pipe(
      pages,
      Arr.map(({ entry, file, headings }) => [
        path.normalize(entry.file),
        { file, ids: headings.ids },
      ]),
    ),
  );
  const linked = Effect.fn(function* linked(page: Read) {
    const source = page.entry.file;
    const here = path.dirname(source);
    const place = { source, here, outlineName: contents.name, bySource } satisfies Place;
    return { ...page, links: yield* resolveLinks(place, page.body) } satisfies Linked;
  });
  return yield* Effect.forEach(pages, linked, sequential);
});

/** @internal */
export const readPages = Effect.fn(function* readPages(contents: Contents, flat: readonly Flat[]) {
  const pages = yield* Effect.forEach(flat, (page) => readPage(contents, page), sequential);
  return yield* linkedPages(contents, pages);
});

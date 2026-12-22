import { Array as Arr, Effect, FileSystem, Option, Path, String as Str, pipe } from "effect";

import { FONTS, requireFile } from "#/document/index.ts";
import { placePages, readOutline } from "#/outline/index.ts";
import type { Contents } from "#/outline/index.ts";
import type { Outline, Page as Listed } from "#/vocabulary/index.ts";

import { requireLanguages } from "./code-languages.ts";
import { renderBody } from "./content.ts";
import { parseMarkdown, splitTitle } from "./markdown.ts";
import { Page } from "./page.ts";
import type { Link, NavGroup, NavItem } from "./page.ts";
import { resolveLinks } from "./resolve.ts";
import type { Place } from "./resolve.ts";
import { SITE_SCRIPT, SITE_STYLE } from "./theme.ts";

/** @hime5 calduren.site.site.built */
export interface Built {
  readonly files: readonly (readonly [string, string])[];
  readonly assets: readonly (readonly [string, string])[];
}

/** @hime5 calduren.site.site.flat */
interface Flat {
  readonly entry: Listed;
  readonly file: string;
  readonly trail: readonly string[];
}

/** @hime5 calduren.site.site.next */
const NEXT = 1;
/** @hime5 calduren.site.site.first */
const FIRST = 0;
/** @hime5 calduren.site.site.last-offset */
const LAST_OFFSET = -1;
/** @hime5 calduren.site.site.sequential */
const sequential = { concurrency: 1 } as const;
/** @hime5 calduren.site.site.unsafe */
const UNSAFE = /[^A-Za-z0-9_-]/gu;

const stripMarkdownExtension = (source: string): string => {
  const lower = Str.toLowerCase(source);
  if (Str.endsWith(".md")(lower) && lower !== ".md" && !Str.endsWith("/.md")(lower)) {
    return Str.slice(FIRST, -".md".length)(source);
  }
  return source;
};

const trimEdgeDashes = (value: string): string => {
  let current = value;
  while (Str.startsWith("-")(current)) {
    current = Str.slice(NEXT)(current);
  }
  while (Str.endsWith("-")(current)) {
    current = Str.slice(FIRST, LAST_OFFSET)(current);
  }
  return current;
};

const uniqueName = (name: string, index: number, used: ReadonlySet<string>): string => {
  if (used.has(`${name}.html`)) {
    return uniqueName(`${name}-${index + NEXT}`, index, used);
  }
  return `${name}.html`;
};

const fileNameOf = (source: string, index: number, used: ReadonlySet<string>): string => {
  if (index === FIRST) {
    return "index.html";
  }
  const base = pipe(
    source,
    stripMarkdownExtension,
    Str.replaceAll("\\", "/"),
    Str.split("/"),
    Arr.filter(Str.isNonEmpty),
    Arr.join("-"),
    Str.replaceAll(UNSAFE, ""),
    trimEdgeDashes,
  );
  const name = pipe(
    Option.liftPredicate(base, (value) => value !== "" && value !== "index"),
    Option.getOrElse(() => `page-${index + NEXT}`),
  );
  return uniqueName(name, index, used);
};

const flatten = (outline: Outline): readonly Flat[] => {
  const none: ReadonlySet<string> = new Set();
  const [, pages] = Arr.mapAccum(
    placePages(outline),
    none,
    (used, { page: entry, trail }, index): readonly [ReadonlySet<string>, Flat] => {
      const file = fileNameOf(entry.file, index, used);
      return [new Set([...used, file]), { entry, file, trail }];
    },
  );
  return pages;
};

const navOf = (
  entries: readonly Listed[],
  fileOf: (source: string) => string,
): readonly NavItem[] =>
  pipe(
    entries,
    Arr.map((entry) => ({
      title: entry.title,
      file: fileOf(entry.file),
      children: navOf(entry.pages ?? [], fileOf),
    })),
  );

/** @hime5 calduren.site.site.site */
interface Site {
  readonly contents: Contents;
  readonly pages: readonly Flat[];
  readonly groups: readonly NavGroup[];
  readonly bySource: ReadonlyMap<string, string>;
}

const neighbour = (pages: readonly Flat[], index: number): Option.Option<Link> =>
  pipe(
    Arr.get(pages, index),
    Option.map((other) => ({ title: other.entry.title, file: other.file })),
  );

const readPage = Effect.fn(function* readPage({ contents }: Site, page: Flat) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const source = page.entry.file;
  const file = yield* requireFile(
    path.join(contents.dir, source),
    `${contents.name} lists ${source}, which does not exist`,
  );
  const text = yield* fs.readFileString(file);
  return yield* requireLanguages(source, parseMarkdown(text));
});

const placeOf = Effect.fn(function* placeOf(site: Site, page: Flat) {
  const path = yield* Path.Path;
  return {
    source: page.entry.file,
    here: path.dirname(page.entry.file),
    sourceDir: site.contents.dir,
    outlineName: site.contents.name,
    bySource: site.bySource,
  } satisfies Place;
});

const pageOf = Effect.fn(function* pageOf(site: Site, page: Flat, index: number) {
  const blocks = yield* readPage(site, page);
  const [pageTitle, body] = splitTitle(blocks, page.entry.title);
  const place = yield* placeOf(site, page);
  const links = yield* resolveLinks(place, body);
  const rendered = renderBody(body, links.resolve);
  const { html } = Page({
    docTitle: site.contents.outline.title,
    pageTitle,
    standalone: index !== FIRST,
    groups: site.groups,
    current: page.file,
    trail: page.trail,
    toc: rendered.toc,
    body: rendered.html,
    prev: neighbour(site.pages, index - NEXT),
    next: neighbour(site.pages, index + NEXT),
    style: SITE_STYLE,
    script: SITE_SCRIPT,
    fonts: FONTS,
  });
  return { file: [page.file, html] as const, assets: links.assets };
});

const siteOf = Effect.fn(function* siteOf(outlineFile: string) {
  const path = yield* Path.Path;
  const contents = yield* readOutline(outlineFile);
  const pages = flatten(contents.outline);
  const bySource: ReadonlyMap<string, string> = new Map(
    pipe(
      pages,
      Arr.map((page) => [path.normalize(page.entry.file), page.file] as const),
    ),
  );
  const fileOf = (source: string): string => {
    const key = path.normalize(source);
    return Option.getOrElse(Option.fromUndefinedOr(bySource.get(key)), () => "");
  };
  const groups = pipe(
    contents.outline.groups,
    Arr.map((group) => ({
      title: Option.fromUndefinedOr(group.title),
      items: navOf(group.pages, fileOf),
    })),
  );
  return { contents, pages, groups, bySource } satisfies Site;
});

/** @internal */
export const build = Effect.fn(function* build(outlineFile: string) {
  const site = yield* siteOf(outlineFile);
  const built = yield* Effect.forEach(
    site.pages,
    (page, index) => pageOf(site, page, index),
    sequential,
  );
  const assets = new Map(
    pipe(
      built,
      Arr.flatMap((page) => page.assets),
    ),
  );
  return {
    files: pipe(
      built,
      Arr.map((page) => page.file),
    ),
    assets: Arr.fromIterable(assets),
  } satisfies Built;
});

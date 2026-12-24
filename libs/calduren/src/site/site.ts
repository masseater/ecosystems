import { Array as Arr, Effect, Option, Path, String as Str, pipe } from "effect";

import { FONTS } from "#/document/index.ts";
import { placePages, readOutline } from "#/outline/index.ts";
import type { Contents } from "#/outline/index.ts";
import type { Outline, Page as Listed } from "#/vocabulary/index.ts";

import { assetNamesOf } from "./assets.ts";
import { Blocks } from "./content.ts";
import { Page } from "./page.ts";
import type { Link, NavGroup, NavItem } from "./page.ts";
import { readPages } from "./read-pages.ts";
import type { Flat, Linked } from "./read-pages.ts";
import { assetsOf, hrefIn } from "./resolve.ts";
import { SITE_SCRIPT, SITE_STYLE } from "./theme.ts";

/** @hime5 calduren.site.site.built */
export interface Built {
  readonly files: readonly (readonly [string, string])[];
  readonly assets: readonly (readonly [string, string])[];
}

/** @hime5 calduren.site.site.next */
const NEXT = 1;
/** @hime5 calduren.site.site.first */
const FIRST = 0;
/** @hime5 calduren.site.site.last-offset */
const LAST_OFFSET = -1;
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
  if (used.has(Str.toLowerCase(`${name}.html`))) {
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
      return [new Set([...used, Str.toLowerCase(file)]), { entry, file, trail }];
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
  readonly pages: readonly Linked[];
  readonly groups: readonly NavGroup[];
  readonly assets: ReadonlyMap<string, string>;
}

const neighbour = (pages: readonly Linked[], index: number): Option.Option<Link> =>
  pipe(
    Arr.get(pages, index),
    Option.map((other) => ({ title: other.entry.title, file: other.file })),
  );

const pageOf = (site: Site, page: Linked, index: number): string => {
  const ctx = { resolve: hrefIn(page.links, site.assets), idOf: page.headings.idOf };
  return Page({
    docTitle: site.contents.outline.title,
    pageTitle: page.title,
    titleId: page.titleId,
    standalone: index !== FIRST,
    groups: site.groups,
    current: page.file,
    trail: page.trail,
    toc: page.headings.toc,
    body: Blocks(page.body, ctx),
    prev: neighbour(site.pages, index - NEXT),
    next: neighbour(site.pages, index + NEXT),
    style: SITE_STYLE,
    script: SITE_SCRIPT,
    fonts: FONTS,
  }).html;
};

const siteOf = Effect.fn(function* siteOf(outlineFile: string) {
  const contents = yield* readOutline(outlineFile);
  const flat = flatten(contents.outline);
  const pages = yield* readPages(contents, flat);
  const files: ReadonlyMap<string, string> = new Map(
    pipe(
      pages,
      Arr.map(({ entry, file }) => [entry.file, file] as const),
    ),
  );
  const fileOf = (source: string): string =>
    Option.getOrElse(Option.fromUndefinedOr(files.get(source)), () => "");
  const groups = pipe(
    contents.outline.groups,
    Arr.map((group) => ({
      title: Option.fromUndefinedOr(group.title),
      items: navOf(group.pages, fileOf),
    })),
  );
  const assets = pipe(
    pages,
    Arr.flatMap(({ links }) => assetsOf(links)),
    assetNamesOf,
  );
  return { contents, pages, groups, assets } satisfies Site;
});

/** @internal */
export const build = Effect.fn(function* build(outlineFile: string) {
  const path = yield* Path.Path;
  const site = yield* siteOf(outlineFile);
  return {
    files: pipe(
      site.pages,
      Arr.map((page, index) => [page.file, pageOf(site, page, index)] as const),
    ),
    assets: pipe(
      Arr.fromIterable(site.assets),
      Arr.map(([source, name]) => [name, path.join(site.contents.dir, source)] as const),
    ),
  } satisfies Built;
});

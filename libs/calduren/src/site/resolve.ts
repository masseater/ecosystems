import { Array as Arr, Effect, Option, Path, String as Str, pipe } from "effect";

import {
  DocumentError,
  decodePath,
  isExternalLink,
  resolveInside,
  safeLink,
} from "#/document/index.ts";

import { hrefsOf } from "./hrefs.ts";
import type { Block } from "./lines.ts";

/** @hime5 calduren.site.resolve.resolved */
export interface Resolved {
  readonly href: string;
  readonly target:
    | { readonly type: "link"; readonly href: string }
    | { readonly type: "asset"; readonly source: string; readonly fragment: string };
}

/** @hime5 calduren.site.resolve.linkable */
export interface Linkable {
  readonly file: string;
  readonly ids: readonly string[];
}

/** @hime5 calduren.site.resolve.place */
export interface Place {
  readonly source: string;
  readonly here: string;
  readonly outlineName: string;
  readonly bySource: ReadonlyMap<string, Linkable>;
}

/** @hime5 calduren.site.resolve.parts */
interface Parts {
  readonly target: string;
  readonly fragment: string;
}

/** @hime5 calduren.site.resolve.first */
const FIRST = 0;
/** @hime5 calduren.site.resolve.top-of-page */
const TOP_OF_PAGE: ReadonlySet<string> = new Set(["#", "#top"]);

const partsOf = (href: string): Parts =>
  Option.match(Str.indexOf("#")(href), {
    onNone: () => ({ target: href, fragment: "" }),
    onSome: (at) => ({
      target: Str.slice(FIRST, at)(href),
      fragment: Str.slice(at)(href),
    }),
  });

const requireHeading = Effect.fn(function* requireHeading(
  place: Place,
  href: string,
  { ids }: Linkable,
) {
  const { target, fragment } = partsOf(href);
  if (fragment === "" || TOP_OF_PAGE.has(fragment)) {
    return href;
  }
  const headings = pipe(
    ids,
    Arr.map((id) => `#${id}`),
  );
  const decoded = yield* decodePath(fragment);
  if (Arr.contains(headings, decoded)) {
    return href;
  }
  const page = Option.getOrElse(Option.liftPredicate(target, Str.isNonEmpty), () => place.source);
  return yield* DocumentError.make({
    reason: `${place.source} links ${href}, but the headings of ${page} are ${Arr.join(headings, ", ")}`,
  });
});

const assetLink = Effect.fn(function* assetLink(place: Place, href: string) {
  const { target, fragment } = partsOf(href);
  const decoded = yield* decodePath(target);
  const source = yield* resolveInside(place.here, decoded, place.source);
  return { href, target: { type: "asset", source, fragment } } satisfies Resolved;
});

const pageLink = Effect.fn(function* pageLink(place: Place, href: string) {
  const path = yield* Path.Path;
  const { target, fragment } = partsOf(href);
  const decoded = yield* decodePath(target);
  const key = path.normalize(path.join(place.here, decoded));
  const page = Option.fromUndefinedOr(place.bySource.get(key));
  if (Option.isNone(page)) {
    return yield* DocumentError.make({
      reason: `${place.source} links ${target}, which ${place.outlineName} does not list`,
    });
  }
  yield* requireHeading(place, href, page.value);
  return {
    href,
    target: { type: "link", href: `${page.value.file}${fragment}` },
  } satisfies Resolved;
});

const headingLink = Effect.fn(function* headingLink(place: Place, href: string) {
  const path = yield* Path.Path;
  const page = Option.fromUndefinedOr(place.bySource.get(path.normalize(place.source)));
  if (Option.isSome(page)) {
    yield* requireHeading(place, href, page.value);
  }
  return { href, target: { type: "link", href } } satisfies Resolved;
});

/** @internal */
export const resolveHref = Effect.fn(function* resolveHref(place: Place, href: string) {
  yield* safeLink(href, place.source);
  if (isExternalLink(href) || Str.startsWith("/")(href)) {
    return { href, target: { type: "link", href } } satisfies Resolved;
  }
  if (Str.startsWith("#")(href)) {
    return yield* headingLink(place, href);
  }
  const path = yield* Path.Path;
  if (Str.toLowerCase(path.extname(partsOf(href).target)) !== ".md") {
    return yield* assetLink(place, href);
  }
  return yield* pageLink(place, href);
});

/** @hime5 calduren.site.resolve.sequential */
const sequential = { concurrency: 1 } as const;

/** @internal */
export const resolveLinks = Effect.fn(function* resolveLinks(
  place: Place,
  blocks: readonly Block[],
) {
  return yield* Effect.forEach(hrefsOf(blocks), (href) => resolveHref(place, href), sequential);
});

export const assetsOf = (links: readonly Resolved[]): readonly string[] =>
  pipe(
    links,
    Arr.flatMap(({ target }) => {
      if (target.type === "asset") {
        return [target.source];
      }
      return [];
    }),
  );

const urlOf = (name: string): string =>
  pipe(name, Str.split("/"), Arr.map(encodeURIComponent), Arr.join("/"));

export const hrefIn = (
  links: readonly Resolved[],
  names: ReadonlyMap<string, string>,
): ((href: string) => string) => {
  const targets: ReadonlyMap<string, string> = new Map(
    pipe(
      links,
      Arr.map(({ href, target }) => {
        if (target.type === "link") {
          return [href, target.href] as const;
        }
        const name = Option.fromUndefinedOr(names.get(target.source));
        const published = Option.getOrElse(name, () => target.source);
        return [href, `${urlOf(published)}${target.fragment}`] as const;
      }),
    ),
  );
  return (href) => Option.getOrElse(Option.fromUndefinedOr(targets.get(href)), () => href);
};

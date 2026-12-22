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
  readonly target: string;
  readonly asset: Option.Option<readonly [string, string]>;
}

/** @hime5 calduren.site.resolve.place */
export interface Place {
  readonly source: string;
  readonly here: string;
  readonly sourceDir: string;
  readonly outlineName: string;
  readonly bySource: ReadonlyMap<string, string>;
}

/** @hime5 calduren.site.resolve.target */
const TARGET = 0;
/** @hime5 calduren.site.resolve.hash */
const HASH = 1;
/** @hime5 calduren.site.resolve.step */
const STEP = 1;

const isLocalHref = (href: string): boolean =>
  Str.startsWith("#")(href) || Str.startsWith("/")(href);

const sanitizeAssetName = (asset: string): string => {
  const joined = pipe(
    asset,
    Str.replaceAll("\\", "/"),
    Str.split("/"),
    Arr.filter(Str.isNonEmpty),
    Arr.join("-"),
  );
  let trimmed = joined;
  while (Str.startsWith(".")(trimmed)) {
    trimmed = Str.slice(STEP)(trimmed);
  }
  if (Str.startsWith("-")(trimmed)) {
    trimmed = Str.slice(STEP)(trimmed);
  }
  return trimmed;
};

const assetLink = Effect.fn(function* assetLink(place: Place, href: string, target: string) {
  const path = yield* Path.Path;
  const asset = yield* resolveInside(place.here, target, place.source);
  const published = `assets/${sanitizeAssetName(asset)}`;
  return {
    href,
    target: published,
    asset: Option.some([published, path.join(place.sourceDir, asset)] as const),
  } satisfies Resolved;
});

const pageLink = Effect.fn(function* pageLink(
  place: Place,
  href: string,
  parts: readonly string[],
) {
  const path = yield* Path.Path;
  const target = Option.getOrElse(Arr.get(parts, TARGET), () => "");
  const decoded = yield* decodePath(target);
  const key = path.normalize(path.join(place.here, decoded));
  const file = Option.fromUndefinedOr(place.bySource.get(key));
  if (Option.isNone(file)) {
    return yield* DocumentError.make({
      reason: `${place.source} links ${target}, which ${place.outlineName} does not list`,
    });
  }
  const linked = Option.match(Arr.get(parts, HASH), {
    onNone: () => file.value,
    onSome: (hash) => `${file.value}#${hash}`,
  });
  return { href, target: linked, asset: Option.none() } satisfies Resolved;
});

/** @internal */
export const resolveHref = Effect.fn(function* resolveHref(place: Place, href: string) {
  yield* safeLink(href, place.source);
  if (isExternalLink(href) || isLocalHref(href)) {
    return { href, target: href, asset: Option.none() } satisfies Resolved;
  }
  const path = yield* Path.Path;
  const parts = Str.split("#")(href);
  const target = Option.getOrElse(Arr.get(parts, TARGET), () => "");
  if (Str.toLowerCase(path.extname(target)) !== ".md") {
    return yield* assetLink(place, href, target);
  }
  return yield* pageLink(place, href, parts);
});

/** @hime5 calduren.site.resolve.links */
export interface Links {
  readonly resolve: (href: string) => string;
  readonly assets: readonly (readonly [string, string])[];
}

/** @hime5 calduren.site.resolve.sequential */
const sequential = { concurrency: 1 } as const;

/** @internal */
export const resolveLinks = Effect.fn(function* resolveLinks(
  place: Place,
  blocks: readonly Block[],
) {
  const links = yield* Effect.forEach(
    hrefsOf(blocks),
    (href) => resolveHref(place, href),
    sequential,
  );
  const targets: ReadonlyMap<string, string> = new Map(
    pipe(
      links,
      Arr.map((link) => [link.href, link.target] as const),
    ),
  );
  const resolve = (href: string): string =>
    Option.getOrElse(Option.fromUndefinedOr(targets.get(href)), () => href);
  const assets = pipe(
    links,
    Arr.flatMap((link) => Option.toArray(link.asset)),
  );
  return { resolve, assets } satisfies Links;
});

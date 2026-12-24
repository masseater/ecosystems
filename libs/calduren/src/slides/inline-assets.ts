import {
  isTokenAtKeyword,
  isTokenCloseParen,
  isTokenFunction,
  isTokenOpenParen,
  isTokenString,
  isTokenURL,
  tokenize,
} from "@csstools/css-tokenizer";
import type { CSSToken } from "@csstools/css-tokenizer";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { Base64 } from "effect/encoding";
import type { DefaultTreeAdapterTypes } from "parse5";

import {
  DocumentError,
  decodePath,
  isExternalLink,
  requireFile,
  resolveInside,
  safeLink,
} from "#/document/index.ts";

/** @hime5 calduren.slides.inline-assets.asset */
export interface Asset {
  readonly here: string;
  readonly deckDir: string;
  readonly source: string;
}

/** @hime5 calduren.inline-assets.child-node */
type ChildNode = DefaultTreeAdapterTypes.ChildNode;

/** @hime5 calduren.inline-assets.element */
type Element = DefaultTreeAdapterTypes.Element;
type Attribute = Element["attrs"][number];
type Inlined<Value> = Effect.Effect<
  Value,
  DocumentError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
>;

/** @hime5 calduren.slides.inline-assets.first */
const FIRST = 0;
/** @hime5 calduren.slides.inline-assets.text */
const TEXT = 1;
/** @hime5 calduren.slides.inline-assets.value */
const VALUE = 4;
/** @hime5 calduren.slides.inline-assets.last */
const LAST = 1;
/** @hime5 calduren.slides.inline-assets.file-functions */
const FILE_FUNCTIONS: ReadonlySet<string> = new Set([
  "url",
  "src",
  "image-set",
  "-webkit-image-set",
]);
/** @hime5 calduren.slides.inline-assets.sequential */
const sequential = { concurrency: 1 } as const;
/** @hime5 calduren.slides.inline-assets.asset-attributes */
const ASSET_ATTRIBUTES: ReadonlySet<string> = new Set(["src", "href", "poster"]);
/** @hime5 calduren.slides.inline-assets.media */
const MEDIA: Readonly<Record<string, string>> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

const refused = (asset: Asset, reason: string): DocumentError =>
  DocumentError.make({ reason: `${asset.source} ${reason}` });

const isPlaced = (ref: string): boolean =>
  ref === "" || isExternalLink(ref) || Str.startsWith("#")(ref) || Str.startsWith("/")(ref);

const mediaOf = Effect.fn(function* mediaOf(asset: Asset, ref: string, file: string) {
  const path = yield* Path.Path;
  const media = Rec.get(MEDIA, Str.toLowerCase(path.extname(file)));
  if (Option.isNone(media)) {
    return yield* refused(
      asset,
      `links ${ref}; only images and fonts can be put in a single-file deck`,
    );
  }
  return media.value;
});

const dataOf = Effect.fn(function* dataOf(asset: Asset, ref: string, target: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const decoded = yield* decodePath(target);
  const inside = yield* resolveInside(asset.here, decoded, asset.source);
  const file = path.join(asset.deckDir, inside);
  const media = yield* mediaOf(asset, ref, file);
  yield* requireFile(file, `${asset.source} links ${ref}, which does not exist`);
  const bytes = yield* fs.readFile(file);
  return `data:${media};base64,${Base64.encode(bytes)}`;
});

const inlinedUrl = Effect.fn(function* inlinedUrl(asset: Asset, ref: string) {
  if (isPlaced(ref)) {
    return ref;
  }
  const at = Option.getOrElse(Str.indexOf("#")(ref), () => ref.length);
  const data = yield* dataOf(asset, ref, Str.slice(FIRST, at)(ref));
  return `${data}${Str.slice(at)(ref)}`;
});

const openedBy = (open: readonly string[], token: CSSToken): readonly string[] => {
  if (isTokenFunction(token)) {
    return [...open, Str.toLowerCase(token[VALUE].value)];
  }
  if (isTokenOpenParen(token)) {
    return [...open, ""];
  }
  if (isTokenCloseParen(token)) {
    return Arr.dropRight(open, LAST);
  }
  return open;
};

const fileIn = (open: readonly string[], token: CSSToken): Option.Option<string> => {
  if (isTokenURL(token)) {
    return Option.some(token[VALUE].value);
  }
  if (isTokenString(token)) {
    return pipe(
      Arr.last(open),
      Option.filter((name) => FILE_FUNCTIONS.has(name)),
      Option.as(token[VALUE].value),
    );
  }
  return Option.none();
};

const writtenAs = (token: CSSToken, url: string): string => {
  if (isTokenURL(token)) {
    return `url("${url}")`;
  }
  return `"${url}"`;
};

const isImport = (token: CSSToken): boolean =>
  isTokenAtKeyword(token) && Str.toLowerCase(token[VALUE].value) === "import";

const inlinedToken = Effect.fn(function* inlinedToken(
  asset: Asset,
  open: readonly string[],
  token: CSSToken,
) {
  const file = pipe(
    fileIn(open, token),
    Option.filter((ref) => !isPlaced(ref)),
  );
  if (Option.isNone(file)) {
    return token[TEXT];
  }
  const url = yield* inlinedUrl(asset, file.value);
  return writtenAs(token, url);
});

/** @internal */
export const inlinedCss = Effect.fn(function* inlinedCss(asset: Asset, css: string) {
  const tokens = tokenize({ css });
  if (pipe(tokens, Arr.some(isImport))) {
    return yield* refused(asset, "has @import; write the styles of a deck in deck.css itself");
  }
  const [, opens] = Arr.mapAccum(tokens, [] as readonly string[], (open, token) => [
    openedBy(open, token),
    open,
  ]);
  const parts = yield* Effect.forEach(
    Arr.zip(opens, tokens),
    ([open, token]) => inlinedToken(asset, open, token),
    sequential,
  );
  return Arr.join(parts, "");
});

const inlinedText = Effect.fn(function* inlinedText(
  asset: Asset,
  node: DefaultTreeAdapterTypes.TextNode,
) {
  if (
    Option.exists(Option.fromNullishOr(node.parentNode), ({ nodeName }) => nodeName === "style")
  ) {
    return { ...node, value: yield* inlinedCss(asset, node.value) };
  }
  return node;
});

const inlinedAttribute = Effect.fn(function* inlinedAttribute(asset: Asset, attribute: Attribute) {
  const { name, value } = attribute;
  if (name === "style") {
    return { ...attribute, value: yield* inlinedCss(asset, value) };
  }
  if (name === "srcset") {
    return yield* refused(asset, "has srcset; a deck stores one image, so write it in src");
  }
  if (!ASSET_ATTRIBUTES.has(name)) {
    return attribute;
  }
  yield* safeLink(value, asset.source);
  return { ...attribute, value: yield* inlinedUrl(asset, value) };
});

/** @internal */
export const inlinedNode = (asset: Asset, node: ChildNode): Inlined<ChildNode> => {
  if ("value" in node) {
    return inlinedText(asset, node);
  }
  if (!("tagName" in node)) {
    return Effect.succeed(node);
  }
  return Effect.gen(function* inlined() {
    const attrs = yield* Effect.forEach(
      node.attrs,
      (attribute) => inlinedAttribute(asset, attribute),
      sequential,
    );
    const childNodes = yield* Effect.forEach(
      node.childNodes,
      (child) => inlinedNode(asset, child),
      sequential,
    );
    return { ...node, attrs, childNodes };
  });
};

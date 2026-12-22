import { attributeOf } from "@r_masseater/quinvaro";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { Base64 } from "effect/encoding";
import { parseFragment, serialize } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

import {
  DocumentError,
  isExternalLink,
  requireFile,
  resolveInside,
  safeLink,
} from "#/document/index.ts";
import { placePages, readOutline } from "#/outline/index.ts";
import type { Contents, Placed } from "#/outline/index.ts";

/** @hime5 calduren.slides.deck.slide */
export interface Slide {
  readonly title: string;
  readonly group: Option.Option<string>;
  readonly source: string;
  readonly className: string;
  readonly body: string;
  readonly notes: string;
}

/** @hime5 calduren.slides.deck.deck */
export interface Deck {
  readonly title: string;
  readonly slides: readonly Slide[];
  readonly css: string;
}

/** @hime5 calduren.slides.deck.asset */
interface Asset {
  readonly here: string;
  readonly deckDir: string;
  readonly source: string;
}

/** @hime5 calduren.slides.deck.sequential */
const sequential = { concurrency: 1 } as const;
/** @hime5 calduren.slides.deck.asset-attrs */
const ASSET_ATTRS: ReadonlySet<string> = new Set(["src", "href"]);
/** @hime5 calduren.slides.deck.media */
const MEDIA: Readonly<Record<string, string>> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/** @hime5 calduren.slides.deck.child-node */
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
/** @hime5 calduren.slides.deck.element */
type Element = DefaultTreeAdapterTypes.Element;

const isElement = (node: ChildNode): node is Element => "tagName" in node && "childNodes" in node;

const isWhitespaceText = (node: ChildNode): boolean =>
  "value" in node && Str.isEmpty(Str.trim(node.value));

const isLocalRef = (ref: string): boolean => Str.startsWith("#")(ref) || Str.startsWith("/")(ref);

const isNotesAside = (node: ChildNode): node is Element =>
  isElement(node) &&
  node.tagName === "aside" &&
  Option.exists(attributeOf("class")(node), (value) => value === "notes");

const inlinedUrl = Effect.fn(function* inlinedUrl(asset: Asset, ref: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const inside = yield* resolveInside(asset.here, ref, asset.source);
  const file = path.join(asset.deckDir, inside);
  const media = Rec.get(MEDIA, Str.toLowerCase(path.extname(file)));
  if (Option.isNone(media)) {
    return yield* DocumentError.make({
      reason: `${asset.source} links ${ref}; only images can be put in a single-file deck`,
    });
  }
  yield* requireFile(file, `${asset.source} links ${ref}, which does not exist`);
  const bytes = yield* fs.readFile(file);
  return `data:${media.value};base64,${Base64.encode(bytes)}`;
});

/** @hime5 calduren.slides.deck.single-node */
const SINGLE_NODE = 1;

const rewriteNodeAssets = (
  node: ChildNode,
  asset: Asset,
): Effect.Effect<
  ChildNode,
  DocumentError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* rewrite() {
    if (!isElement(node)) {
      return node;
    }
    const attrs = yield* Effect.forEach(
      node.attrs,
      Effect.fn(function* rewriteAttr(attr) {
        if (!ASSET_ATTRS.has(attr.name)) {
          return attr;
        }
        yield* safeLink(attr.value, asset.source);
        if (isExternalLink(attr.value) || isLocalRef(attr.value)) {
          return attr;
        }
        const value = yield* inlinedUrl(asset, attr.value);
        return { ...attr, value };
      }),
      sequential,
    );
    const childNodes = yield* Effect.forEach(
      node.childNodes,
      (child) => rewriteNodeAssets(child, asset),
      sequential,
    );
    return { ...node, attrs, childNodes };
  });

/** @hime5 calduren.slides.deck.extracted-notes */
interface ExtractedNotes {
  readonly kept: readonly ChildNode[];
  readonly notes: Option.Option<Element>;
}

const extractChildNotes = (
  state: ExtractedNotes,
  child: ChildNode,
  recurse: (nodes: readonly ChildNode[]) => ExtractedNotes,
): ExtractedNotes => {
  if (Option.isNone(state.notes) && isNotesAside(child)) {
    return { kept: state.kept, notes: Option.some(child) };
  }
  if (isElement(child)) {
    const nested = recurse(child.childNodes);
    const notes = Option.orElse(state.notes, () => nested.notes);
    return { kept: [...state.kept, { ...child, childNodes: [...nested.kept] }], notes };
  }
  return { kept: [...state.kept, child], notes: state.notes };
};

const EMPTY_NOTES: ExtractedNotes = { kept: [], notes: Option.none() };

const extractNotes = (nodes: readonly ChildNode[]): ExtractedNotes =>
  Arr.reduce(nodes, EMPTY_NOTES, (state, child) => extractChildNotes(state, child, extractNotes));

const hasOnlyClassAttr = (element: Element): boolean =>
  pipe(
    element.attrs,
    Arr.every((attr) => attr.name === "class"),
  );

const parseSection = (text: string): Option.Option<Element> => {
  const meaningful = pipe(
    parseFragment(text).childNodes,
    Arr.filter((node) => !isWhitespaceText(node)),
  );
  if (meaningful.length !== SINGLE_NODE) {
    return Option.none();
  }
  const [only] = meaningful;
  if (Predicate.isUndefined(only) || !isElement(only) || only.tagName !== "section") {
    return Option.none();
  }
  return Option.liftPredicate(only, hasOnlyClassAttr);
};

const buildSlide = (
  section: Element,
  placed: Placed,
  rewrittenChildren: readonly ChildNode[],
): Slide => {
  const { kept, notes } = extractNotes(rewrittenChildren);
  return {
    title: placed.page.title,
    group: placed.group,
    source: placed.page.file,
    className: Option.getOrElse(attributeOf("class")(section), () => ""),
    body: Str.trim(serialize({ ...section, childNodes: [...kept] })),
    notes: Option.match(notes, {
      onNone: () => "",
      onSome: (aside) => Str.trim(serialize(aside)),
    }),
  };
};

const readSection = Effect.fn(function* readSection(contents: Contents, source: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = yield* requireFile(
    path.join(contents.dir, source),
    `${contents.name} lists ${source}, which does not exist`,
  );
  const text = yield* fs.readFileString(file);
  const section = parseSection(text);
  if (Option.isNone(section)) {
    return yield* DocumentError.make({
      reason: `${source} must be one <section>, optionally with a class attribute`,
    });
  }
  return section.value;
});

const slideOf = Effect.fn(function* slideOf(contents: Contents, placed: Placed) {
  const path = yield* Path.Path;
  const source = placed.page.file;
  const section = yield* readSection(contents, source);
  const asset: Asset = { here: path.dirname(source), deckDir: contents.dir, source };
  const rewrittenChildren = yield* Effect.forEach(
    section.childNodes,
    (child) => rewriteNodeAssets(child, asset),
    sequential,
  );
  return buildSlide(section, placed, rewrittenChildren);
});

const readOptional = Effect.fn(function* readOptional(file: string) {
  const fs = yield* FileSystem.FileSystem;
  const present = yield* fs.exists(file);
  if (!present) {
    return "";
  }
  return yield* fs.readFileString(file);
});

/** @internal */
export const readDeck = Effect.fn(function* readDeck(outlineFile: string) {
  const path = yield* Path.Path;
  const contents = yield* readOutline(outlineFile);
  const slides = yield* Effect.forEach(
    placePages(contents.outline),
    (placed) => slideOf(contents, placed),
    sequential,
  );
  const css = yield* readOptional(path.join(contents.dir, "deck.css"));
  return { title: contents.outline.title, slides, css } satisfies Deck;
});

import { attributeOf } from "@r_masseater/quinvaro";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  String as Str,
  pipe,
} from "effect";
import { parseFragment, serialize } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

import { DocumentError, requireFile } from "#/document/index.ts";
import { placePages, readOutline } from "#/outline/index.ts";
import type { Contents, Placed } from "#/outline/index.ts";

import { inlinedCss, inlinedNode } from "./inline-assets.ts";
import type { Asset } from "./inline-assets.ts";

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

/** @hime5 calduren.slides.deck.styles */
const STYLES = "deck.css";
/** @hime5 calduren.slides.deck.spaces */
const SPACES = /\s+/u;
/** @hime5 calduren.slides.deck.sequential */
const sequential = { concurrency: 1 } as const;
/** @hime5 calduren.slides.deck.child-node */
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
/** @hime5 calduren.slides.deck.element */
type Element = DefaultTreeAdapterTypes.Element;

const isElement = (node: ChildNode): node is Element => "tagName" in node && "childNodes" in node;

const isWhitespaceText = (node: ChildNode): boolean =>
  "value" in node && Str.isEmpty(Str.trim(node.value));

const isNotesAside = (node: ChildNode): node is Element =>
  isElement(node) &&
  node.tagName === "aside" &&
  Option.exists(attributeOf("class")(node), (value) =>
    Arr.contains(Str.split(SPACES)(value), "notes"),
  );

/** @hime5 calduren.slides.deck.single-node */
const SINGLE_NODE = 1;

/** @hime5 calduren.slides.deck.extracted-notes */
interface ExtractedNotes {
  readonly kept: readonly ChildNode[];
  readonly notes: readonly Element[];
}

const extractNotes = (nodes: readonly ChildNode[]): ExtractedNotes => {
  const [notes, kept] = Arr.mapAccum(
    Arr.fromIterable(nodes),
    [] as readonly Element[],
    (found, child): readonly [readonly Element[], readonly ChildNode[]] => {
      if (isNotesAside(child)) {
        return [[...found, child], []];
      }
      if (!isElement(child)) {
        return [found, [child]];
      }
      const nested = extractNotes(child.childNodes);
      return [[...found, ...nested.notes], [{ ...child, childNodes: [...nested.kept] }]];
    },
  );
  return { kept: Arr.flatten(kept), notes };
};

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
    notes: pipe(
      notes,
      Arr.map((aside) => Str.trim(serialize(aside))),
      Arr.join("\n"),
    ),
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

const idsIn = (nodes: readonly ChildNode[]): readonly string[] =>
  pipe(
    nodes,
    Arr.filter(isElement),
    Arr.flatMap((node) => [...Option.toArray(attributeOf("id")(node)), ...idsIn(node.childNodes)]),
  );

const requireOwnIds = Effect.fn(function* requireOwnIds(slides: readonly Slide[]) {
  const owners = new Map<string, string>();
  for (const { source, body } of slides) {
    for (const id of Arr.dedupe(idsIn(parseFragment(body).childNodes))) {
      const owner = Option.fromUndefinedOr(owners.get(id));
      if (Option.isSome(owner)) {
        return yield* DocumentError.make({
          reason: `${owner.value} and ${source} both have the id ${id}; every slide is in one HTML file, so give them different ids`,
        });
      }
      owners.set(id, source);
    }
  }
  return slides;
});

const slideOf = Effect.fn(function* slideOf(contents: Contents, placed: Placed) {
  const path = yield* Path.Path;
  const source = placed.page.file;
  const section = yield* readSection(contents, source);
  const asset: Asset = { here: path.dirname(source), deckDir: contents.dir, source };
  const rewrittenChildren = yield* Effect.forEach(
    section.childNodes,
    (child) => inlinedNode(asset, child),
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
  yield* requireOwnIds(slides);
  const written = yield* readOptional(path.join(contents.dir, STYLES));
  const css = yield* inlinedCss({ here: ".", deckDir: contents.dir, source: STYLES }, written);
  return { title: contents.outline.title, slides, css } satisfies Deck;
});

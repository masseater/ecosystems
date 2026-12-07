import { Array as Arr, Match, Option, String as Str, Record as Rec, pipe } from "effect";
import { Parser as YamlParser, isCollection, parseDocument } from "yaml";

import type { Parser, Span, Unit } from "./parser.ts";
import { PROSE } from "./prose.ts";
import { inSourceOrder, spansOf } from "./span-tree.ts";

/**
 * Fewest top-level entries a document needs before it is taken as YAML, since almost any text
 * parses as a YAML scalar.
 * @hime5 injection-bisect.yaml.entries
 */
const ENTRIES = 2;

/**
 * Matches a line that looks like YAML structure, such as a key, a list item, a comment or a
 * document marker.
 * @hime5 injection-bisect.yaml.structure
 */
const STRUCTURE = /^(?:\s|- |#|---$|\.\.\.$|[^\s:#][^:\n]*:(?:\s|$))/u;

/**
 * Accepts text that parses without errors into a collection of several entries and whose every line
 * looks structural.
 */
const looksLikeYaml = (text: string): boolean => {
  const document = parseDocument(text);
  const { contents } = document;
  return (
    Arr.isReadonlyArrayEmpty(document.errors) &&
    isCollection(contents) &&
    contents.items.length >= ENTRIES &&
    pipe(
      text,
      Str.split("\n"),
      Arr.filter((line) => Str.trim(line) !== ""),
      Arr.every((line) => STRUCTURE.test(line)),
    )
  );
};

/**
 * Width of the comment marker, skipped so a comment span covers only its text.
 * @hime5 injection-bisect.yaml.comment
 */
const COMMENT = "#".length;

/**
 * Width of the quote around a quoted scalar, trimmed so a span covers only its content.
 * @hime5 injection-bisect.yaml.quote
 */
const QUOTE = '"'.length;

/** Leaf token of the YAML lexer with its kind, position and raw source. */
interface SourceToken {
  readonly type: string;
  readonly offset: number;
  readonly source: string;
}

/** Recognizes a node of the YAML concrete syntax tree that carries its own source text. */
const isSourceToken = (value: unknown): value is SourceToken =>
  Match.value(value).pipe(
    Match.when({ type: Match.string, offset: Match.number, source: Match.string }, () => true),
    Match.orElse(() => false),
  );

/** Gives the span of the text inside a comment or scalar token, without markers or quotes. */
const spanIn = (text: string, token: SourceToken): Option.Option<Span> => {
  const end = token.offset + token.source.length;
  return Match.value(token.type).pipe(
    Match.when("comment", () => Option.some({ start: token.offset + COMMENT, end })),
    Match.when("scalar", () => Option.some({ start: token.offset, end })),
    Match.whenOr("single-quoted-scalar", "double-quoted-scalar", () =>
      Option.some({ start: token.offset + QUOTE, end: end - QUOTE }),
    ),
    Match.when("block-scalar", () =>
      pipe(
        Str.slice(token.offset)(text),
        Str.indexOf(token.source),
        Option.map((at) => {
          const start = at + token.offset;
          return { start, end: start + token.source.length };
        }),
      ),
    ),
    Match.orElse(() => Option.none()),
  );
};

/** Gives the child nodes of a YAML syntax tree node, leaving out its raw source. */
const childrenOf = (value: unknown): readonly unknown[] =>
  Match.value(value).pipe(
    Match.when(Arr.isArray, (items: readonly unknown[]) => items),
    Match.when(Match.record, (record) =>
      pipe(
        Rec.toEntries(record),
        Arr.filter(([key]) => key !== "source"),
        Arr.map(([, child]) => child),
      ),
    ),
    Match.orElse(() => []),
  );

/** Gives the text span of a syntax tree node when it is a source token. */
const ownSpan = (text: string, value: unknown): readonly Span[] => {
  if (isSourceToken(value)) {
    return Option.toArray(spanIn(text, value));
  }
  return [];
};

/** Collects the text spans of every token in a YAML syntax tree. */
const spansIn = spansOf<unknown>({ own: ownSpan, children: childrenOf });

/** Collects the scalars and comments of a YAML document that read like prose, in source order. */
const yamlUnitsOf = (text: string): readonly Unit[] => {
  const spans = pipe(
    [...new YamlParser().parse(text)],
    Arr.flatMap((token) => spansIn(text, token)),
    Arr.filter(({ start, end }) => PROSE.test(Str.slice(start, end)(text))),
  );
  return pipe(
    inSourceOrder(spans),
    Arr.map(({ start, end }): Unit => ({ kind: "prose", start, end })),
  );
};

/**
 * Recognizes YAML documents and splits them into scalar and comment units.
 * @hime5 injection-bisect.yaml.parser
 */
export const yamlParser: Parser = {
  format: "yaml",
  extensions: [".yaml", ".yml"],
  accepts: looksLikeYaml,
  unitsOf: yamlUnitsOf,
};

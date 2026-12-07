import { Array as Arr, Match, Option, Schema, String as Str, pipe } from "effect";

/** Character range in the source file. */
export type Span = Readonly<{ start: number; end: number }>;

/**
 * Piece of generated output: literal text, source copied as is, or text that stands for a source
 * range or for a range that is one unit.
 */
export type Segment =
  | Readonly<{ kind: "text"; text: string }>
  | (Span & Readonly<{ kind: "verbatim" }>)
  | (Span & Readonly<{ kind: "alias"; text: string }>)
  | (Span & Readonly<{ kind: "atom"; text: string }>);

/** Source text with the segments that build output from it. */
export type Rendering = Readonly<{ content: string; segments: readonly Segment[] }>;

/** Name to write as a literal, with the source range it was written at when known. */
export type Named = Readonly<{ name: string; span: Option.Option<Span> }>;

/**
 * Names without quotes, backslashes or line breaks, which can be copied from the source between
 * quotes unchanged.
 * @hime5 node-repo.segment.plain-name
 */
const PLAIN_NAME = /^[^"\\\r\n]*$/u;

/**
 * Double quote that delimits string literals in generated declarations.
 * @hime5 node-repo.segment.quote
 */
const QUOTE = '"';

/** Encodes a string as a JSON string literal. */
const encodeString = Schema.encodeOption(Schema.fromJsonString(Schema.String));

/** Writes a value as a JSON string literal, falling back to an empty literal. */
export const quoted = (value: string): string =>
  Option.getOrElse(encodeString(value), () => `${QUOTE}${QUOTE}`);

/** Makes a segment of literal output text. */
export const text = (value: string): Segment => ({ kind: "text", text: value });

/**
 * Writes a name as a string literal, copied from the source when it is plain so editors map it
 * back, or aliased to its range otherwise.
 */
export const nameLiteral = ({ name, span }: Named): readonly Segment[] =>
  Option.match(span, {
    onNone: () => [text(quoted(name))],
    onSome: ({ start, end }) =>
      Match.value(PLAIN_NAME.test(name)).pipe(
        Match.when(true, (): readonly Segment[] => [
          text(QUOTE),
          { kind: "verbatim", start, end },
          text(QUOTE),
        ]),
        Match.orElse((): readonly Segment[] => [{ kind: "alias", text: quoted(name), start, end }]),
      ),
  });

/**
 * Produces the output text by joining the segments, copying source ranges where they are verbatim.
 */
export const renderSegments = ({ content, segments }: Rendering): string =>
  pipe(
    segments,
    Arr.map((segment) =>
      Match.value(segment).pipe(
        Match.discriminatorsExhaustive("kind")({
          text: ({ text: value }) => value,
          verbatim: ({ start, end }) => pipe(content, Str.slice(start, end)),
          alias: ({ text: value }) => value,
          atom: ({ text: value }) => value,
        }),
      ),
    ),
    Arr.join(""),
  );

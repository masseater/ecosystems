import { Array as Arr, Match, Option, Schema, String as Str, pipe } from "effect";
import { DecodingMode, HtmlEntityDecoder, XmlEntityDecoder } from "entities";

import type { DecodedText, Span, Unit } from "#/document/parser.ts";

/** @hime5 injection-bisect.references.ampersand */
const AMPERSAND = "&";

/** @hime5 injection-bisect.references.backslash */
const BACKSLASH = "\\";

/** @hime5 injection-bisect.references.start */
const START = 0;

/** @hime5 injection-bisect.references.one-character */
const ONE_CHARACTER = 1;

/** @hime5 injection-bisect.references.escaped-length */
const ESCAPED_LENGTH = 6;

/** @hime5 injection-bisect.references.short-escaped-length */
const SHORT_ESCAPED_LENGTH = 2;

/** @hime5 injection-bisect.references.json-escape-lengths */
const JSON_ESCAPE_LENGTHS = [ESCAPED_LENGTH, SHORT_ESCAPED_LENGTH] as const;

/** @hime5 injection-bisect.references.json-string */
const JsonString = Schema.fromJsonString(Schema.String);

const decodeJsonString = Schema.decodeUnknownOption(JsonString);

/** @hime5 injection-bisect.references.entity-decoder */
interface EntityDecoder {
  readonly startEntity: (mode: DecodingMode) => void;
  readonly write: (input: string, at: number) => number;
  readonly end: () => number;
}

/** @hime5 injection-bisect.references.entity-options */
type EntityOptions = Readonly<{ readonly html: boolean; readonly mode: DecodingMode }>;

export const withDecoded = <UnitType extends Unit>(
  unit: UnitType,
  decoded: readonly DecodedText[],
): UnitType => {
  if (Arr.isReadonlyArrayEmpty(decoded)) {
    return unit;
  }
  return { ...unit, decoded };
};

const consumedOf = (decoder: EntityDecoder, written: number): number =>
  Match.value(written >= START).pipe(
    Match.when(true, () => written),
    Match.when(false, () => decoder.end()),
    Match.exhaustive,
  );

const entityAt = (raw: string, at: number, options: EntityOptions): Option.Option<DecodedText> => {
  const emitted: string[] = [];
  const emit = (codePoint: number): void => {
    emitted.push(String.fromCodePoint(codePoint));
  };
  const decoder = Match.value(options.html).pipe(
    Match.when(true, () => new HtmlEntityDecoder(emit)),
    Match.when(false, () => new XmlEntityDecoder(emit)),
    Match.exhaustive,
  );
  decoder.startEntity(options.mode);
  const written = decoder.write(raw, at + ONE_CHARACTER);
  const consumed = consumedOf(decoder, written);
  if (consumed <= START || at + consumed > raw.length) {
    return Option.none();
  }
  return Option.some({
    start: at,
    end: at + consumed,
    text: Arr.join("")(emitted),
  });
};

const positionsIn =
  (separator: string) =>
  (raw: string): readonly number[] => {
    const parts = Str.split(separator)(raw);
    const [, positions] = Arr.mapAccum(
      Arr.dropRight(parts, ONE_CHARACTER),
      START,
      (offset, part) => {
        const at = offset + part.length;
        return [at + separator.length, at] as const;
      },
    );
    return positions;
  };

const referencesIn = (
  raw: string,
  separator: string,
  decodeAt: (raw: string, at: number) => Option.Option<DecodedText>,
): readonly DecodedText[] => {
  const [, found] = Arr.mapAccum(positionsIn(separator)(raw), START, (skipTo, at) => {
    if (at < skipTo) {
      return [skipTo, Option.none<DecodedText>()] as const;
    }
    return Option.match(decodeAt(raw, at), {
      onNone: () => [skipTo, Option.none<DecodedText>()] as const,
      onSome: (piece) => [piece.end, Option.some(piece)] as const,
    });
  });
  return Arr.getSomes(found);
};

const entityReferencesIn = (
  text: string,
  span: Span,
  options: EntityOptions,
): readonly DecodedText[] =>
  pipe(
    Str.slice(span.start, span.end)(text),
    (raw) => referencesIn(raw, AMPERSAND, (inner, at) => entityAt(inner, at, options)),
    Arr.map(({ start, end, text: decoded }) => ({
      start: start + span.start,
      end: end + span.start,
      text: decoded,
    })),
  );

export const htmlTextReferencesIn = (text: string, span: Span): readonly DecodedText[] =>
  entityReferencesIn(text, span, { html: true, mode: DecodingMode.Legacy });

export const htmlAttributeReferencesIn = (text: string, span: Span): readonly DecodedText[] =>
  entityReferencesIn(text, span, { html: true, mode: DecodingMode.Attribute });

export const xmlReferencesIn = (text: string, span: Span): readonly DecodedText[] =>
  entityReferencesIn(text, span, { html: false, mode: DecodingMode.Strict });

const jsonEscape = (raw: string, at: number, length: number): Option.Option<DecodedText> => {
  const candidate = Str.slice(at, at + length)(raw);
  return pipe(
    decodeJsonString(`"${candidate}"`),
    Option.filter((text) => text.length === ONE_CHARACTER),
    Option.map((text) => ({ start: at, end: at + candidate.length, text })),
  );
};

const jsonEscapeAt = (raw: string, at: number): Option.Option<DecodedText> =>
  pipe(
    JSON_ESCAPE_LENGTHS,
    Arr.map((length) => jsonEscape(raw, at, length)),
    Arr.getSomes,
    Arr.head,
  );

export const jsonReferencesIn = (text: string, span: Span): readonly DecodedText[] =>
  pipe(
    Str.slice(span.start, span.end)(text),
    (raw) => referencesIn(raw, BACKSLASH, jsonEscapeAt),
    Arr.map(({ start, end, text: decoded }) => ({
      start: start + span.start,
      end: end + span.start,
      text: decoded,
    })),
  );

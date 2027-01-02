import { Array as Arr, Match, Option, Predicate, String as Str, pipe } from "effect";
import { Parser as XmlParser } from "htmlparser2";

import { decodedTextIn } from "#/document/decoded.ts";
import type { Parser, Unit } from "#/document/parser.ts";

import { PROSE } from "./prose.ts";
import { withDecoded, xmlReferencesIn } from "./references.ts";

/** @hime5 injection-bisect.xml.declarations */
const DECLARATIONS: readonly string[] = ["<?xml", "<rss", "<feed", "<rdf:RDF"];

/** @hime5 injection-bisect.xml.boundary-characters */
const BOUNDARY_CHARACTERS: ReadonlySet<string> = new Set([" ", "\t", "\r", "\n", ">", "/"]);

/** @hime5 injection-bisect.xml.cdata-open */
const CDATA_OPEN = "<![CDATA[";

/** @hime5 injection-bisect.xml.cdata-close */
const CDATA_CLOSE = "]]>";

/** @hime5 injection-bisect.xml.comment-open */
const COMMENT_OPEN = "<!--";

/** @hime5 injection-bisect.xml.comment-close */
const COMMENT_CLOSE = "-->";

/** @hime5 injection-bisect.xml.inclusive */
const INCLUSIVE = 1;

/** @hime5 injection-bisect.xml.start */
const START = 0;

const hasDeclarationPrefix = (trimmed: string): boolean =>
  pipe(
    DECLARATIONS,
    Arr.some((prefix) => {
      if (!Str.startsWith(prefix)(trimmed)) {
        return false;
      }
      const next = trimmed[prefix.length];
      return Predicate.isUndefined(next) || BOUNDARY_CHARACTERS.has(next);
    }),
  );

const looksLikeXml = (text: string): boolean => hasDeclarationPrefix(Str.trimStart(text));

const attributeUnit = (
  text: string,
  parser: XmlParser,
  attribute: { readonly value: string; readonly quote: string | boolean | null | undefined },
): Option.Option<Unit> => {
  const { value, quote } = attribute;
  if (typeof quote !== "string") {
    return Option.none();
  }
  const raw = Str.slice(parser.startIndex, parser.endIndex + INCLUSIVE)(text);
  return pipe(
    Str.indexOf(quote)(raw),
    Option.map((quoteOffset) => parser.startIndex + quoteOffset + quote.length),
    Option.map((from) => {
      const span = { start: from, end: from + value.length };
      const references = xmlReferencesIn(text, span);
      return { span, references, readable: decodedTextIn(text, references)(span) };
    }),
    Option.filter(({ readable }) => PROSE.test(readable) && Str.trim(readable) !== ""),
    Option.map(({ span, references }): Unit => withDecoded({ kind: "prose", ...span }, references)),
  );
};

const delimiterStart = (text: string, from: number, delimiter: string): number => {
  const start = Math.max(START, from - INCLUSIVE);
  return pipe(
    Str.slice(start)(text),
    Str.indexOf(delimiter),
    Option.map((at) => at + start),
    Option.getOrElse(() => start),
  );
};

const closedEnd = (text: string, end: number, close: string): number => {
  const bounded = Math.min(end, text.length);
  const raw = Str.slice(START, bounded)(text);
  return Match.value(Str.endsWith(close)(raw)).pipe(
    Match.when(true, () => bounded - close.length),
    Match.when(false, () => bounded),
    Match.exhaustive,
  );
};

const cdataUnit = (text: string, parser: XmlParser): Option.Option<Unit> => {
  const open = delimiterStart(text, parser.startIndex, CDATA_OPEN);
  const start = open + CDATA_OPEN.length;
  const contentEnd = closedEnd(text, parser.endIndex + INCLUSIVE, CDATA_CLOSE);
  return Option.some({
    kind: "nested",
    format: "",
    start,
    end: contentEnd,
  });
};

const textUnit = (text: string, parser: XmlParser, data: string): Option.Option<Unit> => {
  const end = Math.min(parser.endIndex + INCLUSIVE, text.length);
  const start = end - data.length;
  const span = { start, end };
  const references = xmlReferencesIn(text, span);
  const readable = decodedTextIn(text, references)(span);
  return Match.value(PROSE.test(readable) && Str.trim(readable) !== "").pipe(
    Match.when(true, () => Option.some(withDecoded({ kind: "prose", ...span }, references))),
    Match.when(false, () => Option.none<Unit>()),
    Match.exhaustive,
  );
};

const commentUnit = (text: string, parser: XmlParser): Option.Option<Unit> => {
  const open = delimiterStart(text, parser.startIndex, COMMENT_OPEN);
  const start = open + COMMENT_OPEN.length;
  const contentEnd = closedEnd(text, parser.endIndex + INCLUSIVE, COMMENT_CLOSE);
  return Match.value(contentEnd > start).pipe(
    Match.when(true, () => Option.some<Unit>({ kind: "prose", start, end: contentEnd })),
    Match.when(false, () => Option.none<Unit>()),
    Match.exhaustive,
  );
};

const xmlUnitsOf = (text: string): readonly Unit[] => {
  const units: Unit[] = [];
  let inCdata = false;
  const parser = new XmlParser(
    {
      onattribute: (_name, value, quote): void => {
        const unit = attributeUnit(text, parser, { value, quote });
        if (Option.isSome(unit)) {
          units.push(unit.value);
        }
      },
      oncdatastart: (): void => {
        inCdata = true;
      },
      oncdataend: (): void => {
        inCdata = false;
      },
      ontext: (data): void => {
        const unit = Match.value(inCdata).pipe(
          Match.when(true, () => cdataUnit(text, parser)),
          Match.when(false, () => textUnit(text, parser, data)),
          Match.exhaustive,
        );
        if (Option.isSome(unit)) {
          units.push(unit.value);
        }
      },
      oncomment: (): void => {
        const unit = commentUnit(text, parser);
        if (Option.isSome(unit)) {
          units.push(unit.value);
        }
      },
    },
    { xmlMode: true, decodeEntities: false },
  );
  parser.end(text);
  return units;
};

/** @hime5 injection-bisect.xml.parser */
export const xmlParser: Parser = {
  format: "xml",
  extensions: [
    ".xml",
    ".rss",
    ".atom",
    ".rdf",
    ".svg",
    ".xliff",
    ".xlf",
    ".plist",
    ".kml",
    ".gpx",
    ".opml",
    ".resx",
  ],
  accepts: looksLikeXml,
  unitsOf: xmlUnitsOf,
};

import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";
import { Parser as XmlParser } from "htmlparser2";

import type { Parser, Unit } from "#/document/parser.ts";

import { PROSE } from "./prose.ts";

/** @hime5 injection-bisect.xml.declarations */
const DECLARATIONS: readonly string[] = ["<?xml", "<rss", "<feed", "<rdf:RDF"];

/** @hime5 injection-bisect.xml.boundary-characters */
const BOUNDARY_CHARACTERS: ReadonlySet<string> = new Set([" ", "\t", "\r", "\n", ">", "/"]);

/** @hime5 injection-bisect.xml.cdata-open */
const CDATA_OPEN = "<![CDATA[".length;

/** @hime5 injection-bisect.xml.cdata-close */
const CDATA_CLOSE = "]]>".length;

/** @hime5 injection-bisect.xml.comment-open */
const COMMENT_OPEN = "<!--".length;

/** @hime5 injection-bisect.xml.comment-close */
const COMMENT_CLOSE = "-->".length;

/** @hime5 injection-bisect.xml.inclusive */
const INCLUSIVE = 1;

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
  if (!PROSE.test(value) || typeof quote !== "string") {
    return Option.none();
  }
  const raw = Str.slice(parser.startIndex, parser.endIndex + INCLUSIVE)(text);
  return pipe(
    Str.indexOf(quote)(raw),
    Option.map((quoteOffset) => parser.startIndex + quoteOffset + quote.length),
    Option.map((from): Unit => ({ kind: "prose", start: from, end: from + value.length })),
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
        const end = parser.endIndex + INCLUSIVE;
        if (inCdata) {
          units.push({
            kind: "nested",
            format: "",
            start: parser.startIndex + CDATA_OPEN,
            end: end - CDATA_CLOSE,
          });
        } else if (PROSE.test(data) && Str.trim(data) !== "") {
          units.push({ kind: "prose", start: end - data.length, end });
        }
      },
      oncomment: (): void => {
        units.push({
          kind: "prose",
          start: parser.startIndex + COMMENT_OPEN,
          end: parser.endIndex + INCLUSIVE - COMMENT_CLOSE,
        });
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

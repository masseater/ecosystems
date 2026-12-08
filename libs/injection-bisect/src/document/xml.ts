import { groupOf } from "@r_masseater/node-repo/text";
import { Option, String as Str, Array as Arr, pipe } from "effect";
import { Parser as XmlParser } from "htmlparser2";

import type { Parser, Span, Unit } from "./parser.ts";
import { PROSE } from "./prose.ts";

/** @hime5 injection-bisect.xml.no-offset Fallback position of an attribute match within its tag when the match carries no index. */
const NO_OFFSET = 0;

/** @hime5 injection-bisect.xml.declaration Matches an XML declaration or the root of an RSS, Atom or RDF feed, which marks the text as XML rather than HTML. */
const DECLARATION = /^\s*(?:<\?xml\b|<(?:rss|feed|rdf:RDF)\b)/u;

/** @hime5 injection-bisect.xml.attribute Matches a quoted attribute inside a start tag and captures its value. */
const ATTRIBUTE = /\s[\w:.-]+\s*=\s*(?:"(?<double>[^"]*)"|'(?<single>[^']*)')/gu;

/** @hime5 injection-bisect.xml.cdata-open Width of the opening of a CDATA section, skipped so the nested unit covers only its content. */
const CDATA_OPEN = "<![CDATA[".length;

/** @hime5 injection-bisect.xml.cdata-close Width of the closing of a CDATA section, cut from the end of the nested unit. */
const CDATA_CLOSE = "]]>".length;

/** @hime5 injection-bisect.xml.comment-open Width of the opening of an XML comment, skipped so the unit covers only the comment text. */
const COMMENT_OPEN = "<!--".length;

/** @hime5 injection-bisect.xml.comment-close Width of the closing of an XML comment, cut from the end of its unit. */
const COMMENT_CLOSE = "-->".length;

/** @hime5 injection-bisect.xml.inclusive Step that turns the parser's inclusive end index into an exclusive span end. */
const INCLUSIVE = 1;

const attributeUnits = (text: string, { start, end }: Span): readonly Unit[] =>
  pipe(
    [...pipe(text, Str.slice(start, end), Str.matchAll(ATTRIBUTE))],
    Arr.flatMap((match) => {
      const [whole] = match;
      const value = groupOf("double")(match).pipe(
        Option.orElse(() => groupOf("single")(match)),
        Option.getOrElse(() => ""),
      );
      if (!PROSE.test(value)) {
        return [];
      }
      const from = start + (match.index ?? NO_OFFSET) + whole.length - value.length - "'".length;
      return [{ kind: "prose", start: from, end: from + value.length } satisfies Unit];
    }),
  );

const xmlUnitsOf = (text: string): readonly Unit[] => {
  const units: Unit[] = [];
  let inCdata = false;
  const parser = new XmlParser(
    {
      onopentag: (): void => {
        units.push(
          ...attributeUnits(text, {
            start: parser.startIndex,
            end: parser.endIndex + INCLUSIVE,
          }),
        );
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

/** @hime5 injection-bisect.xml.parser Recognizes XML documents such as feeds, SVG, XLIFF and property lists and splits them into text units. */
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
  accepts: (text) => DECLARATION.test(text),
  unitsOf: xmlUnitsOf,
};

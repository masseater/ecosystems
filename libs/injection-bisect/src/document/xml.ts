import { groupOf } from "@r_masseater/node-repo/text";
import { Option, String as Str, Array as Arr, pipe } from "effect";
import { Parser as XmlParser } from "htmlparser2";

import type { Parser, Span, Unit } from "./parser.ts";
import { PROSE } from "./prose.ts";

/** @hime5 injection-bisect.xml.no-offset */
const NO_OFFSET = 0;

/** @hime5 injection-bisect.xml.declaration */
const DECLARATION = /^\s*(?:<\?xml\b|<(?:rss|feed|rdf:RDF)\b)/u;

/** @hime5 injection-bisect.xml.attribute */
const ATTRIBUTE = /\s[\w:.-]+\s*=\s*(?:"(?<double>[^"]*)"|'(?<single>[^']*)')/gu;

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
  accepts: (text) => DECLARATION.test(text),
  unitsOf: xmlUnitsOf,
};

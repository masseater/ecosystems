import { groupOf } from "@r_masseater/node-repo/text";
import {
  Array as Arr,
  Match,
  Option,
  Order,
  Record as Rec,
  String as Str,
  pipe,
  Struct,
} from "effect";
import type { Element, RootContent } from "hast";
import * as LINGUIST from "linguist-languages";
import type { Language } from "linguist-languages";
import { refractor } from "refractor/all";

import type { Parser, Span, Unit } from "./parser.ts";
import { proseUnitsIn } from "./prose.ts";

/**
 * Matches the highlighter token classes whose text an agent reads as language, comments, strings
 * and attribute values, where an injection can hide.
 * @hime5 injection-bisect.code.read-tokens
 */
const READ = /comment|string|attr-value/u;

/**
 * Offset where a highlighted text starts.
 * @hime5 injection-bisect.code.first-offset
 */
const FIRST = 0;

/**
 * Matches a Markdown code fence, which shows that the text is Markdown with code inside rather than
 * source code.
 * @hime5 injection-bisect.code.fence
 */
const FENCE = /^\s*(?:```|~~~)/mu;

/**
 * Pattern that matches no text, for languages without a signature.
 * @hime5 injection-bisect.code.never
 */
const NEVER = /(?!)/u;

/**
 * Matches a shebang line and captures the interpreter, so a script without extension can be
 * recognized by it.
 * @hime5 injection-bisect.code.shebang
 */
const SHEBANG = /^#!\s*(?:\S*\/)?(?:env\s+(?:-\S+\s+)*)?(?<interpreter>[^\s/]+)/u;

/**
 * Line patterns typical of a few common languages that detect source code without a file name,
 * checked in this order.
 * @hime5 injection-bisect.code.signatures
 */
const SIGNATURES: ReadonlyMap<string, RegExp> = new Map([
  ["typescript", /^(?:export )?(?:interface \w+(?:<[^>\n]*>)? \{|type \w+(?:<[^>\n]*>)? = )/mu],
  [
    "javascript",
    /^(?:import .+ from ["']|export (?:default|const|function|class) |const \w+ = require\()/mu,
  ],
  [
    "python",
    /^(?:from [\w.]+ import |def \w+\(.*\)(?: -> .+)?:$|if __name__ == ["']__main__["']:)/mu,
  ],
  ["ruby", /^(?:require ["'][\w/]+["']|def \w+[?!]?(?:\(.*\))?)$/mu],
  ["kotlin", /^(?:fun main\(|import kotlinx?\.)/mu],
  ["go", /^package \w+$(?=[\s\S]*^func )/mu],
  ["rust", /^(?:use (?:std|crate)::|fn main\(\)|pub fn \w+)/mu],
  ["java", /^(?:package [\w.]+;|import java\.)/mu],
  ["cpp", /^(?:#include <(?:iostream|vector|string|memory)>|using namespace std;)/mu],
  ["c", /^#include\s*[<"]/mu],
  ["csharp", /^(?:using System[\w.]*;|namespace [\w.]+)/mu],
  ["php", /^<\?php/u],
  [
    "sql",
    /^(?:SELECT .+ FROM |INSERT INTO |CREATE (?:TABLE|INDEX|VIEW) |UPDATE \w+ SET |DELETE FROM )/mu,
  ],
  ["swift", /^import (?:SwiftUI|Foundation|UIKit)$/mu],
]);

/**
 * Tells whether a highlighted element is a comment, string or attribute value whose text gets
 * checked.
 */
const isRead = ({ properties }: Element): boolean =>
  pipe(
    Arr.ensure(properties.className),
    Arr.some((name) => READ.test(String(name))),
  );

/** Text piece of highlighted code with its length and whether it is read as language. */
interface Leaf {
  readonly length: number;
  readonly read: boolean;
}

/** Flattens highlighted code into text pieces, marking those inside read tokens. */
const leavesOf = (node: RootContent, read: boolean): readonly Leaf[] =>
  Match.value(node).pipe(
    Match.when({ type: "text" }, ({ value }) => [{ length: value.length, read }]),
    Match.when({ type: "element" }, (element) =>
      pipe(
        element.children,
        Arr.flatMap((child) => leavesOf(child, read || isRead(element))),
      ),
    ),
    Match.orElse(() => []),
  );

/** Turns highlighted code into the offsets of its comments and strings. */
const spansOf = (nodes: readonly RootContent[]): readonly Span[] => {
  const spans: Span[] = [];
  let at = FIRST;
  for (const { length, read } of pipe(
    nodes,
    Arr.flatMap((node) => leavesOf(node, false)),
  )) {
    if (read) {
      spans.push({ start: at, end: at + length });
    }
    at += length;
  }
  return spans;
};

/**
 * Locates the comments and strings of source code in a language as prose to be split into
 * sentences.
 */
const codeUnitsOf =
  (format: string) =>
  (text: string): readonly Unit[] =>
    proseUnitsIn(text)(spansOf(refractor.highlight(text, format).children));

/** Extracts the interpreter named on the shebang line, or an empty string. */
const interpreterOf = (text: string): string =>
  groupOf("interpreter")(SHEBANG.exec(text)).pipe(Option.getOrElse(() => ""));

/** Finds the primary highlighter name of a language registered under an alias. */
const canonicalOf = (name: string): Option.Option<string> =>
  Arr.findFirst(
    Struct.keys(refractor.languages),
    (key) => refractor.languages[key] === refractor.languages[name],
  );

/** Lower-cased name and aliases of a Linguist language. */
const namesOf = ({ name, aliases = [] }: Language): readonly string[] =>
  pipe(
    [name, ...aliases],
    Arr.map((alias) => Str.toLowerCase(alias)),
  );

/** Lower-cased extensions and file names Linguist assigns to a language. */
const fileNamesOf = ({ extensions = [], filenames = [] }: Language): readonly string[] =>
  pipe(
    [...extensions, ...filenames],
    Arr.map((fileName) => Str.toLowerCase(fileName)),
  );

/**
 * Builds the check that recognizes a language's source by its signature or shebang, rejecting
 * Markdown with fences.
 */
const detectorOf = (
  format: string,
  { interpreters = [] }: Language,
): ((text: string) => boolean) => {
  const signature = SIGNATURES.get(format) ?? NEVER;
  return (text) =>
    (signature.test(text) || interpreters.includes(interpreterOf(text))) && !FENCE.test(text);
};

/** Builds a document reader for a Linguist language the highlighter supports. */
const parserOf = (language: Language): Option.Option<Parser> =>
  Arr.findFirst(namesOf(language), (name) => refractor.registered(name)).pipe(
    Option.flatMap(canonicalOf),
    Option.map((format) => ({
      format,
      extensions: fileNamesOf(language),
      aliases: pipe(
        namesOf(language),
        Arr.filter((name) => name !== format),
      ),
      accepts: detectorOf(format, language),
      unitsOf: codeUnitsOf(format),
    })),
  );

/** Ranks a reader by the order of its signature so more specific languages are tried first. */
const bySignature = (parser: Parser): number => {
  const formats = [...SIGNATURES.keys()];
  return Option.getOrElse(
    Arr.findFirstIndex(formats, (format) => format === parser.format),
    () => formats.length,
  );
};

/** Combines readers of Linguist languages that share one highlighter grammar into one. */
const merged = (parsers: Arr.NonEmptyReadonlyArray<Parser>): Parser => {
  const [first] = parsers;
  return {
    format: first.format,
    extensions: Arr.dedupe(
      pipe(
        parsers,
        Arr.flatMap(({ extensions }) => extensions),
      ),
    ),
    aliases: Arr.dedupe(
      pipe(
        parsers,
        Arr.flatMap(({ aliases = [] }) => aliases),
      ),
    ),
    accepts: (text) =>
      pipe(
        parsers,
        Arr.some(({ accepts }) => accepts(text)),
      ),
    unitsOf: first.unitsOf,
  };
};

/**
 * One reader per Linguist programming, data or markup language the highlighter supports.
 * @hime5 injection-bisect.code.language-parsers
 */
const LANGUAGE_PARSERS = pipe(
  Rec.values(LINGUIST),
  Arr.filter(({ type }) => type !== "prose"),
  Arr.flatMap((language) => Option.toArray(parserOf(language))),
);

/**
 * Source code readers with one entry per highlighter grammar.
 * @hime5 injection-bisect.code.merged-parsers
 */
const MERGED_PARSERS = pipe(
  Arr.groupBy(LANGUAGE_PARSERS, ({ format }) => format),
  Rec.values,
  Arr.map((parsers) => merged(parsers)),
);

/**
 * Every source code reader, ordered so languages with a signature are detected first.
 * @hime5 injection-bisect.code.parsers
 */
export const CODE_PARSERS: readonly Parser[] = Arr.sortWith(
  MERGED_PARSERS,
  bySignature,
  Order.Number,
);

/**
 * Gives the source code readers minus the names and extensions that dedicated readers already
 * handle.
 */
export const codeParsersBesides = (own: readonly Parser[]): readonly Parser[] => {
  const claimedNames = new Set(
    pipe(
      own,
      Arr.flatMap(({ format, aliases = [] }) => [format, ...aliases]),
    ),
  );
  const claimedExtensions = new Set(
    pipe(
      own,
      Arr.flatMap(({ extensions }) => extensions),
    ),
  );
  const unclaimed = ({ format, extensions, aliases = [], accepts, unitsOf }: Parser): Parser => ({
    format,
    extensions: pipe(
      extensions,
      Arr.filter((extension) => !claimedExtensions.has(extension)),
    ),
    aliases: pipe(
      aliases,
      Arr.filter((alias) => !claimedNames.has(alias)),
    ),
    accepts,
    unitsOf,
  });
  return pipe(
    CODE_PARSERS,
    Arr.filter(({ format }) => !claimedNames.has(format)),
    Arr.map((parser) => unclaimed(parser)),
  );
};

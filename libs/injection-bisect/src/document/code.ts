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
import { basename } from "pathe";
import { refractor } from "refractor/all";

import type { Parser, Span, Unit } from "./parser.ts";
import { proseUnitsIn } from "./prose.ts";

/** @hime5 injection-bisect.code.read-tokens */
const READ_TOKENS: readonly string[] = ["comment", "string", "attr-value"];

/** @hime5 injection-bisect.code.first-offset */
const FIRST = 0;

/** @hime5 injection-bisect.code.fences */
const FENCES: readonly string[] = ["```", "~~~"];

/** @hime5 injection-bisect.code.shebang */
const SHEBANG = "#!";

/** @hime5 injection-bisect.code.env-program */
const ENV = "env";

/** @hime5 injection-bisect.code.env-option */
const ENV_OPTION = "-";

/** @hime5 injection-bisect.code.env-assignment */
const ENV_ASSIGNMENT = "=";

/** @hime5 injection-bisect.code.signatures */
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
  [
    "sql",
    /^(?:SELECT .+ FROM |INSERT INTO |CREATE (?:TABLE|INDEX|VIEW) |UPDATE \w+ SET |DELETE FROM )/mu,
  ],
  ["swift", /^import (?:SwiftUI|Foundation|UIKit)$/mu],
]);

/** @hime5 injection-bisect.code.php-open */
const PHP_OPEN = "<?php";

const hasFenceLine = (text: string): boolean =>
  pipe(
    Str.split("\n")(text),
    Arr.some((line) => {
      const trimmed = Str.trimStart(line);
      return pipe(
        FENCES,
        Arr.some((fence) => Str.startsWith(fence)(trimmed)),
      );
    }),
  );

const isRead = ({ properties }: Element): boolean =>
  pipe(
    Arr.ensure(properties.className),
    Arr.some((name) => {
      const text = String(name);
      return pipe(
        READ_TOKENS,
        Arr.some((token) => Str.includes(token)(text)),
      );
    }),
  );

/** @hime5 injection-bisect.code.leaf */
interface Leaf {
  readonly length: number;
  readonly read: boolean;
}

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

const codeUnitsOf =
  (format: string) =>
  (text: string): readonly Unit[] =>
    proseUnitsIn(text)(spansOf(refractor.highlight(text, format).children));

const firstLineOf = (text: string): string =>
  Option.match(Str.indexOf("\n")(text), {
    onNone: () => text,
    onSome: (end) => Str.takeLeft(end)(text),
  });

const wordsOf = (line: string): readonly string[] =>
  pipe(line, Str.replaceAll("\t", " "), Str.trim, Str.split(" "), Arr.filter(Str.isNonEmpty));

const isEnvArgument = (word: string): boolean =>
  Str.startsWith(ENV_OPTION)(word) || Str.includes(ENV_ASSIGNMENT)(word);

const commandOf = (program: string, rest: readonly string[]): Option.Option<string> => {
  const name = basename(program);
  if (name !== ENV) {
    return Option.some(name);
  }
  return pipe(
    rest,
    Arr.findFirst((word) => !isEnvArgument(word)),
    Option.map((word) => basename(word)),
  );
};

const programIn = (words: readonly string[]): Option.Option<string> =>
  Arr.matchLeft(words, {
    onEmpty: () => Option.none(),
    onNonEmpty: commandOf,
  });

const interpreterOf = (text: string): Option.Option<string> =>
  pipe(
    Option.some(text),
    Option.filter(Str.startsWith(SHEBANG)),
    Option.map((script) => wordsOf(Str.slice(SHEBANG.length)(firstLineOf(script)))),
    Option.flatMap(programIn),
  );

const canonicalOf = (name: string): Option.Option<string> =>
  Arr.findFirst(
    Struct.keys(refractor.languages),
    (key) => refractor.languages[key] === refractor.languages[name],
  );

const namesOf = ({ name, aliases = [] }: Language): readonly string[] =>
  pipe(
    [name, ...aliases],
    Arr.map((alias) => Str.toLowerCase(alias)),
  );

const fileNamesOf = ({ extensions = [], filenames = [] }: Language): readonly string[] =>
  pipe(
    [...extensions, ...filenames],
    Arr.map((fileName) => Str.toLowerCase(fileName)),
  );

const detectorOf = (
  format: string,
  { interpreters = [] }: Language,
): ((text: string) => boolean) => {
  const signature = Option.fromNullishOr(SIGNATURES.get(format));
  const matchesFormat = (text: string): boolean => {
    if (format === "php") {
      return Str.startsWith(PHP_OPEN)(text);
    }
    return Option.exists(signature, (pattern) => pattern.test(text));
  };
  const isInterpreted = (text: string): boolean =>
    Option.exists(interpreterOf(text), (name) => interpreters.includes(name));
  return (text) => (matchesFormat(text) || isInterpreted(text)) && !hasFenceLine(text);
};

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

const bySignature = (parser: Parser): number => {
  const formats = [...SIGNATURES.keys(), "php"];
  return Option.getOrElse(
    Arr.findFirstIndex(formats, (format) => format === parser.format),
    () => formats.length,
  );
};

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

/** @hime5 injection-bisect.code.language-parsers */
const LANGUAGE_PARSERS = pipe(
  Rec.values(LINGUIST),
  Arr.filter(({ type }) => type !== "prose"),
  Arr.flatMap((language) => Option.toArray(parserOf(language))),
);

/** @hime5 injection-bisect.code.merged-parsers */
const MERGED_PARSERS = pipe(
  Arr.groupBy(LANGUAGE_PARSERS, ({ format }) => format),
  Rec.values,
  Arr.map((parsers) => merged(parsers)),
);

/** @hime5 injection-bisect.code.parsers */
export const CODE_PARSERS: readonly Parser[] = Arr.sortWith(
  MERGED_PARSERS,
  bySignature,
  Order.Number,
);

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

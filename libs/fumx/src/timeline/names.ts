import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";
import { AstUtils, GrammarAST } from "langium";

import type { From } from "#/from.ts";
import { FumxTerminals } from "#generated/langium/ast.ts";
import { FumxGrammar } from "#generated/langium/grammar.ts";

/**
 * First number appended to a name already taken, so duplicates read as name-2, name-3.
 * @hime5 fumx.names.first-suffix
 */
const FIRST_SUFFIX = 2;

/** Collects every keyword literal used in a grammar or one of its rules. */
const keywordsIn: From<GrammarAST.Grammar | GrammarAST.AbstractRule, ReadonlySet<string>> = (
  node,
) =>
  new Set(
    AstUtils.streamAst(node)
      .filter((child): child is GrammarAST.Keyword => GrammarAST.isKeyword(child))
      .map((keyword) => keyword.value),
  );

/**
 * The fumx Langium grammar, read to learn which words a name cannot be.
 * @hime5 fumx.names.grammar
 */
const grammar = FumxGrammar();

/**
 * Keywords the Name rule accepts, which may still be used as part names.
 * @hime5 fumx.names.allowed-keywords
 */
const allowedKeywords = pipe(
  grammar.rules,
  Arr.findFirst((rule) => rule.name === "Name"),
  Option.match({ onNone: () => new Set<string>(), onSome: keywordsIn }),
);

/**
 * Every keyword of the fumx grammar.
 * @hime5 fumx.names.all-keywords
 */
const allKeywords = Arr.fromIterable(keywordsIn(grammar));

/**
 * Keywords that would not parse as a part name.
 * @hime5 fumx.names.reserved
 */
const reserved = new Set(
  pipe(
    allKeywords,
    Arr.filter((keyword) => !allowedKeywords.has(keyword)),
  ),
);

/**
 * Patterns of terminals other than ID, a name must match none of them to parse as an identifier.
 * @hime5 fumx.names.other-terminals
 */
const otherTerminals = pipe(
  Rec.toEntries(FumxTerminals),
  Arr.filter(([name]) => name !== "ID"),
  Arr.map(([, pattern]) => new RegExp(`^(?:${pattern.source})$`, "u")),
);

/**
 * Whole-string pattern of the ID terminal that a part name must match.
 * @hime5 fumx.names.identifier
 */
const identifier = new RegExp(`^(?:${FumxTerminals.ID.source})$`, "u");

/**
 * Tells whether a candidate parses as a part name, being an identifier that is neither reserved nor
 * another token.
 */
const isUsable: From<string, boolean> = (name) =>
  identifier.test(name) &&
  !reserved.has(name) &&
  !pipe(
    otherTerminals,
    Arr.some((pattern) => pattern.test(name)),
  );

/** Turns free text such as a track name into lowercase hyphenated words without leading digits. */
const slugOf: From<string, string> = (text) =>
  pipe(
    text,
    Str.normalize("NFKD"),
    Str.toLowerCase,
    Str.replaceAll(/[^a-z0-9]+/gu, "-"),
    Str.replaceAll(/^[-0-9]+|-+$/gu, ""),
  );

/** Picks the first candidate whose slug is a usable part name, falling back to part. */
export const nameFrom: From<readonly string[], string> = (candidates) =>
  pipe(
    candidates,
    Arr.map(slugOf),
    Arr.findFirst(isUsable),
    Option.getOrElse(() => "part"),
  );

/** Makes a name distinct from those taken by appending the lowest free number. */
export const uniqueAmong: From<ReadonlySet<string>, From<string, string>> = (taken) => (name) =>
  pipe(
    Arr.range(FIRST_SUFFIX, taken.size + FIRST_SUFFIX),
    Arr.map((suffix) => `${name}-${String(suffix)}`),
    Arr.prepend(name),
    Arr.findFirst((candidate) => isUsable(candidate) && !taken.has(candidate)),
    Option.getOrElse(() => `${name}-${String(taken.size)}`),
  );

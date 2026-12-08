import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";
import { AstUtils, GrammarAST } from "langium";

import type { From } from "#/from.ts";
import { FumxTerminals } from "#generated/langium/ast.ts";
import { FumxGrammar } from "#generated/langium/grammar.ts";

/** @hime5 fumx.names.first-suffix First number appended to a name already taken, so duplicates read as name-2, name-3. */
const FIRST_SUFFIX = 2;

const keywordsIn: From<GrammarAST.Grammar | GrammarAST.AbstractRule, ReadonlySet<string>> = (
  node,
) =>
  new Set(
    AstUtils.streamAst(node)
      .filter((child): child is GrammarAST.Keyword => GrammarAST.isKeyword(child))
      .map((keyword) => keyword.value),
  );

/** @hime5 fumx.names.grammar The fumx Langium grammar, read to learn which words a name cannot be. */
const grammar = FumxGrammar();

/** @hime5 fumx.names.allowed-keywords Keywords the Name rule accepts, which may still be used as part names. */
const allowedKeywords = pipe(
  grammar.rules,
  Arr.findFirst((rule) => rule.name === "Name"),
  Option.match({ onNone: () => new Set<string>(), onSome: keywordsIn }),
);

/** @hime5 fumx.names.all-keywords Every keyword of the fumx grammar. */
const allKeywords = Arr.fromIterable(keywordsIn(grammar));

/** @hime5 fumx.names.reserved Keywords that would not parse as a part name. */
const reserved = new Set(
  pipe(
    allKeywords,
    Arr.filter((keyword) => !allowedKeywords.has(keyword)),
  ),
);

/** @hime5 fumx.names.other-terminals Patterns of terminals other than ID, a name must match none of them to parse as an identifier. */
const otherTerminals = pipe(
  Rec.toEntries(FumxTerminals),
  Arr.filter(([name]) => name !== "ID"),
  Arr.map(([, pattern]) => new RegExp(`^(?:${pattern.source})$`, "u")),
);

/** @hime5 fumx.names.identifier Whole-string pattern of the ID terminal that a part name must match. */
const identifier = new RegExp(`^(?:${FumxTerminals.ID.source})$`, "u");

const isUsable: From<string, boolean> = (name) =>
  identifier.test(name) &&
  !reserved.has(name) &&
  !pipe(
    otherTerminals,
    Arr.some((pattern) => pattern.test(name)),
  );

const slugOf: From<string, string> = (text) =>
  pipe(
    text,
    Str.normalize("NFKD"),
    Str.toLowerCase,
    Str.replaceAll(/[^a-z0-9]+/gu, "-"),
    Str.replaceAll(/^[-0-9]+|-+$/gu, ""),
  );

export const nameFrom: From<readonly string[], string> = (candidates) =>
  pipe(
    candidates,
    Arr.map(slugOf),
    Arr.findFirst(isUsable),
    Option.getOrElse(() => "part"),
  );

export const uniqueAmong: From<ReadonlySet<string>, From<string, string>> = (taken) => (name) =>
  pipe(
    Arr.range(FIRST_SUFFIX, taken.size + FIRST_SUFFIX),
    Arr.map((suffix) => `${name}-${String(suffix)}`),
    Arr.prepend(name),
    Arr.findFirst((candidate) => isUsable(candidate) && !taken.has(candidate)),
    Option.getOrElse(() => `${name}-${String(taken.size)}`),
  );

import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";
import type {
  AnsiCQuotedPart,
  DoubleQuotedChild,
  DoubleQuotedPart,
  HereDoc,
  LiteralPart,
  LocaleStringPart,
  SingleQuotedPart,
  Word,
  WordPart,
} from "unbash";

import { bracedWords } from "./braces.ts";
import { FIELD_BREAK, joined, valueOf } from "./expansion.ts";
import type { Expansion, Variables } from "./expansion.ts";

/** @hime5 dravonel.words.blanks */
const BLANKS = /[ \t\n]+/gu;

/** @hime5 dravonel.words.part */
type Part = WordPart | DoubleQuotedChild;

/** @hime5 dravonel.words.verbatim-part */
type VerbatimPart = LiteralPart | SingleQuotedPart | AnsiCQuotedPart;

const isVerbatim = (part: Part): part is VerbatimPart =>
  part.type === "Literal" || part.type === "SingleQuoted" || part.type === "AnsiCQuoted";

const isDoubleQuoted = (part: Part): part is DoubleQuotedPart | LocaleStringPart =>
  part.type === "DoubleQuoted" || part.type === "LocaleString";

const isQuoted = (part: Part): boolean =>
  isDoubleQuoted(part) || part.type === "SingleQuoted" || part.type === "AnsiCQuoted";

const isExpansion = (part: Part): part is Expansion =>
  part.type === "SimpleExpansion" ||
  part.type === "ParameterExpansion" ||
  part.type === "CommandExpansion";

const wordValue = ({ parts, value }: Word, read: (part: Part) => string): string => {
  if (Predicate.isUndefined(parts)) {
    return value;
  }
  return pipe(parts, Arr.map(read), Arr.join(""));
};

const partText =
  (variables: Variables) =>
  (part: Part): string => {
    if (isVerbatim(part)) {
      return part.value;
    }
    if (isDoubleQuoted(part)) {
      return pipe(part.parts, Arr.map(partText(variables)), Arr.join(""));
    }
    if (isExpansion(part)) {
      const textOf = (word: Word): string => wordValue(word, partText(variables));
      return pipe(
        valueOf({ variables, textOf })(part),
        Option.getOrElse(() => part.text),
      );
    }
    return part.text;
  };

export const wordText =
  (variables: Variables) =>
  (word: Word): string =>
    joined(wordValue(word, partText(variables)));

const countOf = (text: string, part: string): number => Str.split(part)(text).length;

const isInsideSubstitution = (text: string): boolean => countOf(text, "$(") > countOf(text, ")");

const separatorAfter = (broken: string): string => {
  if (isInsideSubstitution(Arr.lastNonEmpty(Str.split(FIELD_BREAK)(broken)))) {
    return " ";
  }
  return FIELD_BREAK;
};

const withBrokenBlanks = (value: string): string => {
  const [first, ...pieces] = Str.split(BLANKS)(value);
  return Arr.reduce(pieces, first, (broken, piece) => `${broken}${separatorAfter(broken)}${piece}`);
};

const brokenText =
  (variables: Variables) =>
  (part: Part): string => {
    const textOf = wordText(variables);
    return pipe(
      Option.liftPredicate(part, isExpansion),
      Option.flatMap(valueOf({ variables, textOf })),
      Option.match({
        onNone: () => partText(variables)(part),
        onSome: withBrokenBlanks,
      }),
    );
  };

const fieldsOf =
  (variables: Variables) =>
  (parts: readonly WordPart[]): readonly string[] => {
    const keepsEmpty = pipe(parts, Arr.some(isQuoted));
    return pipe(
      parts,
      Arr.map(brokenText(variables)),
      Arr.join(""),
      Str.split(FIELD_BREAK),
      Arr.filter((field) => keepsEmpty || Str.isNonEmpty(field)),
    );
  };

export const wordFields =
  (variables: Variables) =>
  (word: Word): readonly string[] => {
    if (Predicate.isUndefined(word.parts)) {
      return [word.value];
    }
    return pipe(bracedWords(word.parts), Arr.flatMap(fieldsOf(variables)));
  };

export const documentText =
  (variables: Variables) =>
  ({ body, delimiter }: HereDoc): string => {
    const isQuotedDelimiter = Predicate.isNotUndefined(delimiter) && delimiter.quoted;
    if (isQuotedDelimiter || Predicate.isUndefined(body.parts)) {
      return body.text;
    }
    return pipe(body.parts, Arr.map(partText(variables)), Arr.join(""), joined);
  };

import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";
import type {
  AnsiCQuotedPart,
  DoubleQuotedChild,
  DoubleQuotedPart,
  HereDoc,
  LiteralPart,
  LocaleStringPart,
  ParameterExpansionPart,
  SimpleExpansionPart,
  SingleQuotedPart,
  Word,
  WordPart,
} from "unbash";

/** @hime5 dravonel.words.variables */
export type Variables = ReadonlyMap<string, string>;

/** @hime5 dravonel.words.sigil */
const SIGIL = 1;

/** @hime5 dravonel.words.field-break */
const FIELD_BREAK = "\u0000";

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

const keepsValue = ({ operation, prefix, index }: ParameterExpansionPart): boolean =>
  Predicate.isUndefined(prefix) &&
  Predicate.isUndefined(index) &&
  (Predicate.isUndefined(operation) ||
    (operation.type === "Default" && !Str.endsWith("+")(operation.operator)));

const isExpansion = (part: Part): part is SimpleExpansionPart | ParameterExpansionPart =>
  part.type === "SimpleExpansion" || part.type === "ParameterExpansion";

const valueOf =
  (variables: Variables) =>
  (part: SimpleExpansionPart | ParameterExpansionPart): Option.Option<string> => {
    if (part.type === "SimpleExpansion") {
      return Option.fromNullishOr(variables.get(Str.slice(SIGIL)(part.text)));
    }
    return pipe(
      Option.fromNullishOr(variables.get(part.parameter)),
      Option.filter(() => keepsValue(part)),
      Option.filter((value) => Predicate.isUndefined(part.operation) || Str.isNonEmpty(value)),
    );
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
      return pipe(
        valueOf(variables)(part),
        Option.getOrElse(() => part.text),
      );
    }
    return part.text;
  };

const brokenText =
  (variables: Variables) =>
  (part: Part): string =>
    pipe(
      Option.liftPredicate(part, isExpansion),
      Option.flatMap(valueOf(variables)),
      Option.match({
        onNone: () => partText(variables)(part),
        onSome: Str.replaceAll(BLANKS, FIELD_BREAK),
      }),
    );

export const wordText =
  (variables: Variables) =>
  (word: Word): string => {
    if (Predicate.isUndefined(word.parts)) {
      return word.value;
    }
    return pipe(word.parts, Arr.map(partText(variables)), Arr.join(""));
  };

export const wordFields =
  (variables: Variables) =>
  (word: Word): readonly string[] => {
    const { parts } = word;
    if (Predicate.isUndefined(parts)) {
      return [word.value];
    }
    const keepsEmpty = pipe(parts, Arr.some(isQuoted));
    return pipe(
      parts,
      Arr.map(brokenText(variables)),
      Arr.join(""),
      Str.split(FIELD_BREAK),
      Arr.filter((field) => keepsEmpty || Str.isNonEmpty(field)),
    );
  };

export const documentText =
  (variables: Variables) =>
  ({ body, delimiter }: HereDoc): string => {
    const isQuotedDelimiter = Predicate.isNotUndefined(delimiter) && delimiter.quoted;
    if (isQuotedDelimiter || Predicate.isUndefined(body.parts)) {
      return body.text;
    }
    return pipe(body.parts, Arr.map(partText(variables)), Arr.join(""));
  };

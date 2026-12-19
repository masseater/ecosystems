import { Array as Arr, Predicate, String as Str, pipe } from "effect";
import type {
  AnsiCQuotedPart,
  DoubleQuotedChild,
  LiteralPart,
  ParameterExpansionPart,
  SingleQuotedPart,
  Word,
  WordPart,
} from "unbash";

/** @hime5 node-repo.shell-commands.words.variables */
export type Variables = ReadonlyMap<string, string>;

/** @hime5 node-repo.shell-commands.words.sigil */
const SIGIL = 1;

/** @hime5 node-repo.shell-commands.words.part */
type Part = WordPart | DoubleQuotedChild;

/** @hime5 node-repo.shell-commands.words.verbatim-part */
type VerbatimPart = LiteralPart | SingleQuotedPart | AnsiCQuotedPart;

const isVerbatim = (part: Part): part is VerbatimPart =>
  part.type === "Literal" || part.type === "SingleQuoted" || part.type === "AnsiCQuoted";

const isPlainParameter = (part: ParameterExpansionPart): boolean =>
  Predicate.isUndefined(part.operation) &&
  Predicate.isUndefined(part.prefix) &&
  Predicate.isUndefined(part.index);

const parameterText =
  (variables: Variables) =>
  (part: ParameterExpansionPart): string => {
    if (isPlainParameter(part)) {
      return variables.get(part.parameter) ?? part.text;
    }
    return part.text;
  };

const partText =
  (variables: Variables) =>
  (part: Part): string => {
    if (isVerbatim(part)) {
      return part.value;
    }
    if (part.type === "DoubleQuoted") {
      return pipe(part.parts, Arr.map(partText(variables)), Arr.join(""));
    }
    if (part.type === "SimpleExpansion") {
      return variables.get(Str.slice(SIGIL)(part.text)) ?? part.text;
    }
    if (part.type === "ParameterExpansion") {
      return parameterText(variables)(part);
    }
    return part.text;
  };

export const wordText =
  (variables: Variables) =>
  (word: Word): string => {
    if (Predicate.isUndefined(word.parts)) {
      return word.value;
    }
    return pipe(word.parts, Arr.map(partText(variables)), Arr.join(""));
  };

import { Option, Predicate, String as Str, pipe } from "effect";
import type {
  CommandExpansionPart,
  ParameterDefaultOperation,
  ParameterExpansionPart,
  SimpleExpansionPart,
  Word,
} from "unbash";

/** @hime5 dravonel.expansion.variables */
export type Variables = ReadonlyMap<string, string>;

/** @hime5 dravonel.expansion.field-break */
export const FIELD_BREAK = "\u0000";

/** @hime5 dravonel.expansion.sigil */
const SIGIL = 1;

/** @hime5 dravonel.expansion.all-elements */
const ALL_ELEMENTS = "@";

/** @hime5 dravonel.expansion.joined-elements */
const JOINED_ELEMENTS = "*";

/** @hime5 dravonel.expansion.process-substitution */
const PROCESS_SUBSTITUTION = "<(";

/** @hime5 dravonel.expansion.expansion */
export type Expansion = SimpleExpansionPart | ParameterExpansionPart | CommandExpansionPart;

/** @hime5 dravonel.expansion.reading */
type Reading = Readonly<{ variables: Variables; textOf: (word: Word) => string }>;

export const joined: (value: string) => string = Str.replaceAll(FIELD_BREAK, " ");

export const elementKey = (name: string, index: string): string => `${name}[${index}]`;

const held = (variables: Variables, key: string): Option.Option<string> =>
  Option.fromNullishOr(variables.get(key));

export const outputOfFile = (variables: Variables, file: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(file, Str.startsWith(PROCESS_SUBSTITUTION)),
    Option.flatMap((text) => held(variables, text)),
  );

const valueIn = (
  variables: Variables,
  { parameter, index }: ParameterExpansionPart,
): Option.Option<string> => {
  if (Predicate.isUndefined(index)) {
    return held(variables, parameter);
  }
  if (index.value === JOINED_ELEMENTS) {
    return pipe(held(variables, elementKey(parameter, ALL_ELEMENTS)), Option.map(joined));
  }
  return held(variables, elementKey(parameter, index.value));
};

const defaulted = (
  value: Option.Option<string>,
  { operator, operand }: ParameterDefaultOperation,
  textOf: Reading["textOf"],
): Option.Option<string> => {
  const isPresent = (text: string): boolean =>
    !Str.startsWith(":")(operator) || Str.isNonEmpty(text);
  const present = pipe(value, Option.filter(isPresent));
  const other = (): Option.Option<string> => Option.some(textOf(operand));
  if (Str.endsWith("+")(operator)) {
    return pipe(present, Option.flatMap(other));
  }
  if (Str.endsWith("?")(operator)) {
    return present;
  }
  return pipe(present, Option.orElse(other));
};

const parameterValue = (
  { variables, textOf }: Reading,
  part: ParameterExpansionPart,
): Option.Option<string> => {
  const { operation, prefix } = part;
  if (Predicate.isNotUndefined(prefix)) {
    return Option.none();
  }
  const value = valueIn(variables, part);
  if (Predicate.isUndefined(operation)) {
    return value;
  }
  if (operation.type === "Default") {
    return defaulted(value, operation, textOf);
  }
  return Option.none();
};

export const valueOf =
  (reading: Reading) =>
  (part: Expansion): Option.Option<string> => {
    if (part.type === "ParameterExpansion") {
      return parameterValue(reading, part);
    }
    if (part.type === "SimpleExpansion") {
      return held(reading.variables, Str.slice(SIGIL)(part.text));
    }
    return held(reading.variables, part.text);
  };

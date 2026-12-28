import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";
import type { Assignment, Word } from "unbash";

import { FIELD_BREAK, elementKey } from "./expansion.ts";
import type { Variables } from "./expansion.ts";
import { wordFields, wordText } from "./words.ts";

/** @hime5 dravonel.variables.directory */
const DIRECTORY = "cd ";

/** @hime5 dravonel.variables.home */
const HOME = "~";

/** @hime5 dravonel.variables.rooted */
const ROOTED = /^[/~]/u;

/** @hime5 dravonel.variables.positional */
const POSITIONAL = /^(?:\d+|[@*])$/u;

/** @hime5 dravonel.variables.script-name */
const SCRIPT_NAME = 0;

/** @hime5 dravonel.variables.first-parameter */
const FIRST_PARAMETER = 1;

/** @hime5 dravonel.variables.all */
const ALL = "@";

/** @hime5 dravonel.variables.all-joined */
const ALL_JOINED = "*";

/** @hime5 dravonel.variables.entries */
type Entries = readonly (readonly [string, string])[];

const changed = (
  variables: Variables,
  isKept: (key: string) => boolean,
  entries: Entries,
): Variables =>
  new Map([
    ...pipe(
      [...variables],
      Arr.filter(([key]) => isKept(key)),
    ),
    ...entries,
  ]);

const isOutside =
  (name: string) =>
  (key: string): boolean =>
    key !== name && !Str.startsWith(`${name}[`)(key);

export const fromDirectory =
  (variables: Variables) =>
  (file: string): string =>
    pipe(
      Option.fromNullishOr(variables.get(DIRECTORY)),
      Option.filter(() => !ROOTED.test(file)),
      Option.match({ onNone: () => file, onSome: (directory) => `${directory}/${file}` }),
    );

export const entered = (variables: Variables, operand: Option.Option<string>): Variables => {
  const directory = pipe(
    operand,
    Option.map(fromDirectory(variables)),
    Option.getOrElse(() => HOME),
  );
  return changed(variables, (key) => key !== DIRECTORY, [[DIRECTORY, directory]]);
};

export const forgotten = (variables: Variables, names: readonly string[]): Variables =>
  Arr.reduce(names, variables, (known, name) => changed(known, isOutside(name), []));

const joinedAs = (key: string, values: readonly string[], separator: string): Entries => {
  if (Arr.isReadonlyArrayEmpty(values)) {
    return [];
  }
  return [[key, Arr.join(values, separator)]];
};

const withArray = (variables: Variables, name: string, elements: readonly string[]): Variables =>
  changed(variables, isOutside(name), [
    ...pipe(
      elements,
      Arr.take(FIRST_PARAMETER),
      Arr.map((element) => [name, element] as const),
    ),
    ...pipe(
      elements,
      Arr.map((element, at) => [elementKey(name, String(at)), element] as const),
    ),
    ...joinedAs(elementKey(name, ALL), elements, FIELD_BREAK),
  ]);

const elementsOf = (variables: Variables, elements: readonly Word[]): readonly string[] =>
  pipe(elements, Arr.flatMap(wordFields(variables)));

const heldElements = (variables: Variables, { name, append }: Assignment): readonly string[] => {
  const key = elementKey(name, ALL);
  return pipe(
    Option.fromNullishOr(variables.get(key)),
    Option.filter(() => append === true),
    Option.match({ onNone: () => [], onSome: Str.split(FIELD_BREAK) }),
  );
};

const withText = (variables: Variables, { name, append }: Assignment, text: string): Variables => {
  if (append === true) {
    const before = variables.get(name) ?? `\${${name}}`;
    return changed(variables, () => true, [[name, `${before}${text}`]]);
  }
  return changed(variables, () => true, [[name, text]]);
};

const withAssignment = (variables: Variables, assignment: Assignment): Variables => {
  const { name, value, index } = assignment;
  if (value.type !== "Word") {
    const elements = elementsOf(variables, value.elements);
    return withArray(variables, name, [...heldElements(variables, assignment), ...elements]);
  }
  if (Predicate.isNotUndefined(index)) {
    return changed(variables, (key) => key !== elementKey(name, ALL), [
      [elementKey(name, index.value), wordText(variables)(value)],
    ]);
  }
  return withText(variables, assignment, wordText(variables)(value));
};

export const assigned = (variables: Variables, assignments: readonly Assignment[]): Variables =>
  Arr.reduce(assignments, variables, withAssignment);

export const withoutParameters = (variables: Variables): Variables =>
  changed(variables, (key) => !POSITIONAL.test(key), []);

export const withParameters = (variables: Variables, words: readonly string[]): Variables => {
  const parameters = Arr.drop(words, FIRST_PARAMETER);
  return changed(variables, (key) => !POSITIONAL.test(key), [
    ...pipe(
      words,
      Arr.map((word, at) => [String(at + SCRIPT_NAME), word] as const),
    ),
    ...joinedAs(ALL, parameters, FIELD_BREAK),
    ...joinedAs(ALL_JOINED, parameters, " "),
  ]);
};

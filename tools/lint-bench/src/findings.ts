import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

/**
 * Where a linter reported a finding and under which rule, the parts that identify it across tools.
 */
export interface Location {
  readonly path: string;
  readonly line: number | string;
  readonly rule: string;
}

/**
 * Result when a linter output could not be read, which counts as no findings.
 * @hime5 lint-bench.findings.no-findings
 */
const NO_FINDINGS: readonly string[] = [];

/** Parses text as JSON when it is valid, without failing otherwise. */
const decodeJson = Schema.decodeOption(Schema.fromJsonString(Schema.Unknown));

/** Non-empty lines of a linter output, with trailing spaces removed. */
export const linesOf = (text: string): readonly string[] =>
  pipe(Str.split(text, "\n"), Arr.map(Str.trimEnd), Arr.filter(Str.isNonEmpty));

/**
 * Comparable key of a finding, with a leading ./ dropped from the path so tools that print it
 * agree.
 */
export const keyOf = ({ path, line, rule }: Location): string =>
  `${Str.replace(/^\.\//u, "")(path)}:${line}:${rule}`;

/** Reads a named capture of a match, empty when it did not capture. */
const groupOf =
  (groups: Readonly<Record<string, string | undefined>>) =>
  (name: string): string =>
    Option.getOrElse(Option.fromNullishOr(groups[name]), () => "");

/** Finding key built from the path, line and rule captures of a matched output line. */
const keyOfMatch = (found: RegExpExecArray): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(found.groups),
    Option.map(groupOf),
    Option.map((group) => keyOf({ path: group("path"), line: group("line"), rule: group("rule") })),
  );

/** Reads finding keys from the output lines a pattern with path, line and rule captures matches. */
export const matching =
  (pattern: RegExp) =>
  (text: string): readonly string[] =>
    pipe(
      linesOf(text),
      Arr.map((line) => Option.flatMap(Option.fromNullishOr(pattern.exec(line)), keyOfMatch)),
      Arr.getSomes,
    );

/** Output lines that mention the given text, each counted as one finding. */
export const containing =
  (needle: string) =>
  (text: string): readonly string[] =>
    pipe(linesOf(text), Arr.filter(Str.includes(needle)));

/** Linter output parsed as JSON, when it is. */
export const jsonOf = (text: string): Option.Option<unknown> => decodeJson(Str.trim(text));

/** Finding keys when the output could be read, otherwise none. */
export const orNone = (found: Option.Option<readonly string[]>): readonly string[] =>
  Option.getOrElse(found, () => NO_FINDINGS);

/** Positional keys for findings that carry no location, so only their number is compared. */
export const indexKeys = (items: readonly unknown[]): readonly string[] =>
  pipe(
    items,
    Arr.map((_item, index) => String(index)),
  );

/**
 * Reads finding keys from JSON output with a decoder for its shape and a function that keys the
 * decoded value.
 */
export const fromJson =
  <Item>(decode: (input: unknown) => Option.Option<Item>) =>
  (keys: (item: Item) => readonly string[]) =>
  (text: string): readonly string[] =>
    orNone(pipe(jsonOf(text), Option.flatMap(decode), Option.map(keys)));

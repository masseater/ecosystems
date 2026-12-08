import { Option, String as Str, pipe } from "effect";

/** Reads the named groups of a pattern's first match in a text. */
export const groupsOf =
  (pattern: RegExp) =>
  (text: string): Option.Option<Readonly<Partial<Record<string, string>>>> =>
    pipe(
      text,
      Str.match(pattern),
      Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    );

/** Reads one named group of a regular expression match. */
export const groupOf =
  (name: string) =>
  (match: RegExpMatchArray | null | undefined): Option.Option<string> =>
    pipe(
      Option.fromNullishOr(match),
      Option.flatMap((found) => Option.fromNullishOr(found.groups)),
      Option.flatMap((groups) => Option.fromNullishOr(groups[name])),
    );

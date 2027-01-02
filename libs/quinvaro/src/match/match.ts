import { Option, String as Str, pipe } from "effect";

export const groupsOf =
  (pattern: RegExp) =>
  (text: string): Option.Option<Readonly<Partial<Record<string, string>>>> =>
    pipe(
      new RegExp(pattern.source, Str.replace("g", "")(pattern.flags)).exec(text),
      Option.fromNullishOr,
      Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    );

export const groupOf =
  (name: string) =>
  (match: RegExpMatchArray | null | undefined): Option.Option<string> =>
    pipe(
      Option.fromNullishOr(match),
      Option.flatMap((found) => Option.fromNullishOr(found.groups)),
      Option.flatMap((groups) => Option.fromNullishOr(groups[name])),
    );

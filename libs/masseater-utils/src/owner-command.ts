import { Array as Arr, Option, String as Str, pipe } from "effect";

const OWNER_BODIES: readonly RegExp[] = [
  /<message\b[^>]*\bfrom="human"[^>]*\btrust="principal"[^>]*>(?<body>[\s\S]*?)<\/message>/gu,
  /<cited\b[^>]*\bauthor="user"[^>]*>(?<body>[\s\S]*?)<\/cited>/gu,
];

const bodiesOf = (prompt: string): readonly string[] =>
  pipe(
    OWNER_BODIES,
    Arr.flatMap((pattern) => Arr.fromIterable(pipe(prompt, Str.matchAll(pattern)))),
    Arr.map((found) =>
      pipe(
        Option.fromUndefinedOr(found.groups),
        Option.flatMap((groups) => Option.fromUndefinedOr(groups["body"])),
      ),
    ),
    Arr.getSomes,
  );

const argumentsAfter =
  (text: string) =>
  (command: string): Option.Option<string> =>
    pipe(
      Option.some(Str.trimStart(text)),
      Option.filter(Str.startsWith(command)),
      Option.map((typed) => Str.slice(command.length)(typed)),
      Option.filter((rest) => Str.isEmpty(rest) || /^\s/u.test(rest)),
      Option.map(Str.trim),
    );

const typedIn =
  (commands: readonly string[]) =>
  (text: string): Option.Option<string> =>
    Arr.findFirst(commands, argumentsAfter(text));

const ownerBody =
  (commands: readonly string[]) =>
  (prompt: string): Option.Option<string> =>
    pipe(bodiesOf(prompt), Arr.map(typedIn(commands)), Arr.getSomes, Arr.last);

export const ownerCommand = (prompt: string, commands: readonly string[]): Option.Option<string> =>
  Option.orElse(typedIn(commands)(prompt), () => ownerBody(commands)(prompt));

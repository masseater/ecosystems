import { Array as Arr, Option, String as Str, pipe } from "effect";

import { programOf } from "./launch.ts";
import { hasLetter, isOption } from "./options.ts";
import type { Simple } from "./simple.ts";

/** @hime5 dravonel.printed.hole */
const HOLE = "%s";

/** @hime5 dravonel.printed.after-last-hole */
const AFTER_LAST_HOLE = 1;

/** @hime5 dravonel.printed.one-hole */
const ONE_HOLE = 1;

/** @hime5 dravonel.printed.echo-letters */
const ECHO_LETTERS: ReadonlySet<string> = new Set("Een");
/** @hime5 dravonel.printed.after-dash */
const AFTER_DASH = 1;
/** @hime5 dravonel.printed.escape-letter */
const ESCAPE_LETTER = "e";

/** @hime5 dravonel.printed.escaped-newline */
const ESCAPED_NEWLINE = String.raw`\n`;

const unescaped: (text: string) => string = Str.replaceAll(ESCAPED_NEWLINE, "\n");

const isEchoOption = (arg: string): boolean =>
  isOption(arg) &&
  pipe(
    Str.slice(AFTER_DASH)(arg),
    Arr.fromIterable,
    Arr.every((letter) => ECHO_LETTERS.has(letter)),
  );

const isPlain = (arg: string): boolean => !isOption(arg);

const echoed = (args: readonly string[]): string => {
  const text = pipe(args, Arr.dropWhile(isEchoOption), Arr.join(" "));
  if (pipe(args, Arr.takeWhile(isEchoOption), Arr.some(hasLetter(ESCAPE_LETTER)))) {
    return unescaped(text);
  }
  return text;
};

const filled = (pieces: readonly string[], values: readonly string[]): string =>
  pipe(
    pieces,
    Arr.flatMap((piece, at) => [piece, values.at(at) ?? ""]),
    Arr.join(""),
  );

const formatted = (args: readonly string[]): Option.Option<string> =>
  pipe(
    args,
    Arr.dropWhile((arg) => arg === "--"),
    Arr.matchLeft({
      onEmpty: () => Option.none(),
      onNonEmpty: (format, values) => {
        const pieces = Str.split(HOLE)(unescaped(format));
        const holes = pieces.length - AFTER_LAST_HOLE;
        if (holes < ONE_HOLE || Arr.isReadonlyArrayEmpty(values)) {
          return Option.some(pipe(pieces, Arr.join("")));
        }
        return pipe(
          Arr.chunksOf(values, holes),
          Arr.map((chunk) => filled(pieces, chunk)),
          Arr.join(""),
          Option.some,
        );
      },
    }),
  );

const passedOn = (args: readonly string[], stdin: Option.Option<string>): Option.Option<string> =>
  pipe(
    stdin,
    Option.filter(() => !pipe(args, Arr.some(isPlain))),
  );

const nothing = (): Option.Option<string> => Option.some("");

type Print = typeof passedOn;

/** @hime5 dravonel.printed.printers */
const PRINTERS: ReadonlyMap<string, Print> = new Map<string, Print>([
  ["echo", (args): Option.Option<string> => Option.some(echoed(args))],
  ["printf", formatted],
  ["cat", passedOn],
  ["tee", (...[, stdin]): Option.Option<string> => stdin],
  [":", nothing],
  ["cd", nothing],
  ["export", nothing],
  ["set", nothing],
  ["true", nothing],
]);

export const printedBy = ({ words, stdin }: Simple): Option.Option<string> =>
  pipe(
    programOf(words),
    Option.match({
      onNone: nothing,
      onSome: ({ name, args }) =>
        pipe(
          Option.fromNullishOr(PRINTERS.get(name)),
          Option.flatMap((print) => print(args, stdin)),
        ),
    }),
  );

export const printedTogether = (
  first: Option.Option<string>,
  second: Option.Option<string>,
): Option.Option<string> =>
  pipe(
    Option.all([first, second]),
    Option.map((texts) => pipe(texts, Arr.filter(Str.isNonEmpty), Arr.join("\n"))),
  );

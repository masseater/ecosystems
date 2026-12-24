import { Array, Boolean, Match, Option, String, pipe } from "effect";

/** @hime5 tarquelo.rust-text.control-limit */
const CONTROL_LIMIT = 0x20;

/** @hime5 tarquelo.rust-text.hex-radix */
const HEX = 16;

/** @hime5 tarquelo.rust-text.first-index */
const FIRST = 0;

/** @hime5 tarquelo.rust-text.line-break */
const LINE_BREAK = /\r\n|\r|\n/u;

/** @hime5 tarquelo.rust-text.path-separator */
export const PATH_SEPARATOR = "::";

const { raw } = globalThis.String;

export const when =
  (condition: boolean) =>
  (lines: () => readonly string[]): readonly string[] =>
    Boolean.match(condition, { onTrue: lines, onFalse: () => [] });

export const docLines =
  (indent: string) =>
  (doc: Option.Option<string>): readonly string[] =>
    pipe(
      doc,
      Option.map((text) =>
        pipe(
          text,
          String.split(LINE_BREAK),
          Array.map((line) => String.trimEnd(`${indent}/// ${line}`)),
        ),
      ),
      Option.getOrElse((): readonly string[] => []),
    );

export const shortName = (path: string): string =>
  pipe(path, String.split(PATH_SEPARATOR), Array.lastNonEmpty);

const control = (char: string): Option.Option<number> =>
  pipe(
    char,
    String.codePointAt(FIRST),
    Option.filter((point) => point < CONTROL_LIMIT),
  );

const escapeChar = (char: string): string =>
  Match.value(char).pipe(
    Match.when("\\", () => raw`\\`),
    Match.when('"', () => raw`\"`),
    Match.when("\n", () => raw`\n`),
    Match.when("\r", () => raw`\r`),
    Match.when("\t", () => raw`\t`),
    Match.orElse((value) =>
      pipe(
        control(value),
        Option.match({
          onNone: () => value,
          onSome: (point) => `${raw`\u`}{${point.toString(HEX)}}`,
        }),
      ),
    ),
  );

export const escape = (value: string): string =>
  pipe(Array.fromIterable(value), Array.map(escapeChar), Array.join(""));

/** @hime5 tarquelo.rust-text.attribute */
export interface Attribute {
  readonly name: string;
  readonly parts: readonly string[];
  readonly indent: string;
}

export const attribute = ({ name, parts, indent }: Attribute): readonly string[] =>
  when(Array.isReadonlyArrayNonEmpty(parts))(() => [
    `${indent}#[${name}(${pipe(parts, Array.join(", "))})]`,
  ]);

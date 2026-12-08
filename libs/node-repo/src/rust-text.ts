import { Array, Boolean, Match, Option, String, pipe } from "effect";

/**
 * First code point that is printable, below which characters are escaped as Unicode in Rust
 * strings.
 * @hime5 node-repo.rust-text.control-limit
 */
const CONTROL_LIMIT = 0x20;

/**
 * Radix used to write escaped code points in Rust Unicode escapes.
 * @hime5 node-repo.rust-text.hex-radix
 */
const HEX = 16;

/**
 * Position of the only code point of a single character.
 * @hime5 node-repo.rust-text.first-index
 */
const FIRST = 0;

/** Template tag that keeps backslashes literal, used to write Rust escape sequences. */
const { raw } = globalThis.String;

/**
 * Emits generated lines only when a condition holds, so optional Rust output reads as one
 * expression.
 */
export const when =
  (condition: boolean) =>
  (lines: () => readonly string[]): readonly string[] =>
    Boolean.match(condition, { onTrue: lines, onFalse: () => [] });

/** Turns an optional description into Rust doc comment lines at a given indentation. */
export const docLines =
  (indent: string) =>
  (doc: Option.Option<string>): readonly string[] =>
    pipe(
      doc,
      Option.map((text) =>
        pipe(
          text,
          String.split("\n"),
          Array.map((line) => String.trimEnd(`${indent}/// ${line}`)),
        ),
      ),
      Option.getOrElse((): readonly string[] => []),
    );

/** Code point of a character that is a control character, if it is one. */
const control = (char: string): Option.Option<number> =>
  pipe(
    char,
    String.codePointAt(FIRST),
    Option.filter((point) => point < CONTROL_LIMIT),
  );

/** Writes one character as it must appear inside a Rust string literal. */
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

/** Makes text safe to place inside a Rust string literal. */
export const escape = (value: string): string =>
  pipe(Array.fromIterable(value), Array.map(escapeChar), Array.join(""));

/** A Rust attribute to emit, with its arguments and the indentation of the line. */
export interface Attribute {
  readonly name: string;
  readonly parts: readonly string[];
  readonly indent: string;
}

/** Writes a Rust attribute line, or nothing when it has no arguments. */
export const attribute = ({ name, parts, indent }: Attribute): readonly string[] =>
  when(Array.isReadonlyArrayNonEmpty(parts))(() => [
    `${indent}#[${name}(${pipe(parts, Array.join(", "))})]`,
  ]);

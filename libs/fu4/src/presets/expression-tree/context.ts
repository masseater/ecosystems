import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { ContextExpr, Expr } from "#/presets/expression-tree/types.ts";

/**
 * Shape of a valid context pattern: dotted names whose later segments may be a star wildcard.
 * @hime5 fu4.expression-context.pattern-syntax
 */
const PATTERN = /^[A-Za-z0-9_-]+(?:\.(?:[A-Za-z0-9_-]+|\*))*$/u;

/**
 * Part count of a context reference made of a head and a single property.
 * @hime5 fu4.expression-context.pair-length
 */
const PAIR = 2;

/**
 * Position of the leading name of a context reference.
 * @hime5 fu4.expression-context.head-position
 */
const HEAD = 0;

/**
 * Position of the property after the head of a two-part context reference.
 * @hime5 fu4.expression-context.tail-position
 */
const TAIL = 1;

/** How a context relates to a pattern: an exact match, or a property beneath it. */
type Comparison = "child" | "match";

/** Reads the key of an index written with a string literal, as in a['b']. */
const stringIndex = (part: Expr): Option.Option<string> => {
  if (
    part.type === "index" &&
    part.inner.expr.type === "literal" &&
    part.inner.expr.literal.kind === "string"
  ) {
    return Option.some(part.inner.expr.literal.value);
  }
  return Option.none();
};

/**
 * Reads the property name a part of a context reference names, whether dotted or indexed by a
 * string.
 */
const tailName = (last: Expr): Option.Option<string> => {
  if (last.type === "identifier") {
    return Option.some(last.name);
  }
  return stringIndex(last);
};

/**
 * Tells whether one part of a context reference fits a pattern segment, case-insensitively or by
 * star.
 */
const comparePart = (pattern: string, part: Expr): boolean =>
  pattern === "*" ||
  Option.exists(tailName(part), (name) => Str.toLowerCase(pattern) === Str.toLowerCase(name));

/**
 * Relates a context reference to a dotted pattern, telling whether it matches exactly or lies
 * beneath it.
 */
const compare = (pattern: string, context: ContextExpr): Option.Option<Comparison> => {
  if (!PATTERN.test(pattern)) {
    return Option.none();
  }
  const patterns = Str.split(".")(pattern);
  const shared = Math.min(patterns.length, context.parts.length);
  const prefix = Arr.zip(Arr.take(patterns, shared), Arr.take(context.parts, shared));
  if (
    !pipe(
      prefix,
      Arr.every(([each, part]) => comparePart(each, part.expr)),
    )
  ) {
    return Option.none();
  }
  if (patterns.length === context.parts.length) {
    return Option.some("match");
  }
  return Option.liftPredicate<Comparison>("child", () => patterns.length < context.parts.length);
};

/**
 * Tells whether a context reference matches a pattern exactly, such as github.event.issue.title.
 */
export const matchesPattern =
  (pattern: string) =>
  (context: ContextExpr): boolean =>
    Option.contains(compare(pattern, context), "match");

/** Tells whether a context reference matches a pattern or names a property beneath it. */
export const childOf =
  (pattern: string) =>
  (context: ContextExpr): boolean =>
    Option.isSome(compare(pattern, context));

/**
 * Gives the property name of a context reference made of a head and one property, such as the name
 * in secrets.NAME.
 */
export const singleTail = (context: ContextExpr): Option.Option<string> => {
  if (context.parts.length !== PAIR) {
    return Option.none();
  }
  return pipe(
    Arr.get(context.parts, HEAD),
    Option.filter((head) => head.expr.type === "identifier"),
    Option.flatMap(() => Arr.get(context.parts, TAIL)),
    Option.flatMap((tail) => tailName(tail.expr)),
  );
};

/**
 * Writes one part of a context reference as a pattern segment, with indexes and stars as a
 * wildcard.
 */
const partPattern = (part: Expr): Option.Option<string> =>
  tailName(part).pipe(
    Option.orElse(() =>
      Option.liftPredicate("*", () => part.type === "star" || part.type === "index"),
    ),
  );

/**
 * One ASCII capital letter, the only characters lowered when a context is written as a pattern.
 * @hime5 fu4.expression-context.ascii-upper
 */
const ASCII_UPPER = /^[A-Z]$/u;

/** Lowers a single ASCII capital and leaves every other character as is. */
const asciiLower = (char: string): string => {
  if (ASCII_UPPER.test(char)) {
    return Str.toLowerCase(char);
  }
  return char;
};

/** Lowers only ASCII letters of text, matching how the runner normalizes context names. */
const lowerAscii = (text: string): string =>
  pipe(Str.split("")(text), Arr.map(asciiLower), Arr.join(""));

/**
 * Writes a context reference as a lowercase dotted pattern with wildcards, unless it starts with a
 * call.
 */
export const asPattern = (context: ContextExpr): Option.Option<string> =>
  pipe(
    Arr.head(context.parts),
    Option.filter((head) => head.expr.type !== "call"),
    Option.flatMap(() =>
      Option.all(
        pipe(
          context.parts,
          Arr.map((part) => partPattern(part.expr)),
        ),
      ),
    ),
    Option.map((parts) => lowerAscii(Arr.join(parts, "."))),
  );

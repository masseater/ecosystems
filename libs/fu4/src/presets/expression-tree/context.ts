import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { ContextExpr, Expr } from "#/presets/expression-tree/types.ts";

/** @hime5 fu4.expression-context.pattern-syntax Shape of a valid context pattern: dotted names whose later segments may be a star wildcard. */
const PATTERN = /^[A-Za-z0-9_-]+(?:\.(?:[A-Za-z0-9_-]+|\*))*$/u;

/** @hime5 fu4.expression-context.pair-length Part count of a context reference made of a head and a single property. */
const PAIR = 2;

/** @hime5 fu4.expression-context.head-position Position of the leading name of a context reference. */
const HEAD = 0;

/** @hime5 fu4.expression-context.tail-position Position of the property after the head of a two-part context reference. */
const TAIL = 1;

type Comparison = "child" | "match";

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

const tailName = (last: Expr): Option.Option<string> => {
  if (last.type === "identifier") {
    return Option.some(last.name);
  }
  return stringIndex(last);
};

const comparePart = (pattern: string, part: Expr): boolean =>
  pattern === "*" ||
  Option.exists(tailName(part), (name) => Str.toLowerCase(pattern) === Str.toLowerCase(name));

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

export const matchesPattern =
  (pattern: string) =>
  (context: ContextExpr): boolean =>
    Option.contains(compare(pattern, context), "match");

export const childOf =
  (pattern: string) =>
  (context: ContextExpr): boolean =>
    Option.isSome(compare(pattern, context));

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

const partPattern = (part: Expr): Option.Option<string> =>
  tailName(part).pipe(
    Option.orElse(() =>
      Option.liftPredicate("*", () => part.type === "star" || part.type === "index"),
    ),
  );

/** @hime5 fu4.expression-context.ascii-upper One ASCII capital letter, the only characters lowered when a context is written as a pattern. */
const ASCII_UPPER = /^[A-Z]$/u;

const asciiLower = (char: string): string => {
  if (ASCII_UPPER.test(char)) {
    return Str.toLowerCase(char);
  }
  return char;
};

const lowerAscii = (text: string): string =>
  pipe(Str.split("")(text), Arr.map(asciiLower), Arr.join(""));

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

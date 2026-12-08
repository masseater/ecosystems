import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Evaluation } from "#/presets/expression-tree/types.ts";

import { display } from "./evaluation.ts";

/** Format string of a format() call together with every argument, the string itself first. */
interface Template {
  readonly text: string;
  readonly args: readonly Evaluation[];
}

/** Text one placeholder or escaped brace expands to and the offset where scanning resumes. */
interface Step {
  readonly text: string;
  readonly next: number;
}

/**
 * Offset where scanning of the format string begins.
 * @hime5 fu4.format.start
 */
const START = 0;

/**
 * Step past one character, and the shift from a placeholder number to its argument after the format
 * string.
 * @hime5 fu4.format.next
 */
const NEXT = 1;

/**
 * Length of a doubled brace escape.
 * @hime5 fu4.format.pair
 */
const PAIR = 2;

/**
 * Finds the next opening or closing brace in the format string.
 * @hime5 fu4.format.brace
 */
const BRACE = /[{}]/u;

/**
 * Reads the argument number at the start of a placeholder.
 * @hime5 fu4.format.digits
 */
const DIGITS = /^\d+/u;

/**
 * Doubled braces that stand for one literal brace in a format string.
 * @hime5 fu4.format.escapes
 */
const ESCAPES = new Set(["{{", "}}"]);

/** Shifts an index found in a slice back to an offset in the whole string. */
const after =
  (from: number) =>
  (found: Option.Option<number>): Option.Option<number> =>
    pipe(
      found,
      Option.map((at) => at + from),
    );

/** Finds the next brace at or after an offset. */
const nextBrace =
  (text: string) =>
  (from: number): Option.Option<number> =>
    pipe(Str.slice(from)(text), Str.search(BRACE), after(from));

/** Finds the closing brace that ends a placeholder opened at an offset. */
const closeAfter =
  (text: string) =>
  (open: number): Option.Option<number> =>
    pipe(Str.slice(open + NEXT)(text), Str.indexOf("}"), after(open + NEXT));

/** Expands a doubled brace at an offset to the single brace it stands for. */
const escaped =
  (text: string) =>
  (at: number): Option.Option<Step> =>
    pipe(
      Option.liftPredicate(Str.slice(at, at + PAIR)(text), (pair) => ESCAPES.has(pair)),
      Option.map((pair) => ({ text: Str.slice(NEXT)(pair), next: at + PAIR })),
    );

/**
 * Expands a numbered placeholder to the displayed value of its argument, failing when the
 * placeholder is malformed or out of range.
 */
const argumentAt =
  (template: Template) =>
  (open: number): Option.Option<Step> =>
    Option.gen(function* parse() {
      const close = yield* Option.filter(closeAfter(template.text)(open), (at) => at > open + NEXT);
      const [digits] = yield* Option.fromNullishOr(
        DIGITS.exec(Str.slice(open + NEXT)(template.text)),
      );
      const value = yield* Arr.get(template.args, Number(digits) + NEXT);
      return { text: display(value), next: close + NEXT };
    });

/** Expands whatever starts at a brace, where a lone closing brace is valid only as an escape. */
const stepAt =
  (template: Template) =>
  (brace: number): Option.Option<Step> => {
    const escape = escaped(template.text)(brace);
    if (Str.startsWith("}", brace)(template.text)) {
      return escape;
    }
    return Option.orElse(escape, () => argumentAt(template)(brace));
  };

/**
 * Expands the rest of a format string from an offset, failing as GitHub Actions does on an invalid
 * placeholder.
 */
const formatFrom =
  (template: Template) =>
  (from: number, done: string): Option.Option<string> => {
    const brace = nextBrace(template.text)(from);
    if (Option.isNone(brace)) {
      return Option.some(done + Str.slice(from)(template.text));
    }
    const before = done + Str.slice(from, brace.value)(template.text);
    return pipe(
      stepAt(template)(brace.value),
      Option.flatMap((step) => formatFrom(template)(step.next, before + step.text)),
    );
  };

/**
 * Evaluates the format() expression function statically, so rules can see the string a workflow
 * builds.
 */
export const formatTemplate = (args: readonly Evaluation[]): Option.Option<string> =>
  Option.flatMap(Arr.head(args), (first) => formatFrom({ text: display(first), args })(START, ""));

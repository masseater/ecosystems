import { groupsOf } from "@r_masseater/node-repo/text";
import { Array as Arr, Match, Option, String as Str, pipe } from "effect";

import type { SourceComment } from "#/read-song/index.ts";

/**
 * Pattern of a fumx-ignore, fumx-disable or fumx-enable comment, capturing its kind and the rule
 * list after it.
 * @hime5 fumx.suppressions.directive-pattern
 */
const DIRECTIVE =
  /^fumx-(?<kind>ignore-next-line|ignore-file|ignore|disable|enable)(?:\s(?<rest>[\s\S]*))?$/u;

/**
 * Separator of two or more dashes after which a suppression comment gives its reason.
 * @hime5 fumx.suppressions.reason-separator
 */
const REASON = /\s-{2,}(?:\s|$)/u;

/**
 * Opening of a line comment in a song.
 * @hime5 fumx.suppressions.line-comment-mark
 */
const LINE_MARK = "//";

/**
 * Opening of a block comment in a song.
 * @hime5 fumx.suppressions.block-comment-start
 */
const BLOCK_START = "/*";

/**
 * Closing of a block comment in a song.
 * @hime5 fumx.suppressions.block-comment-end
 */
const BLOCK_END = "*/";

/**
 * Separator between rule names in a suppression comment.
 * @hime5 fumx.suppressions.rule-list-separator
 */
const LIST = ",";

/**
 * Line offset of the line that an ignore-next-line comment covers.
 * @hime5 fumx.suppressions.next-line-offset
 */
const NEXT = 1;

/**
 * Column assumed for a finding that has none, so a range comment on the same line counts as before
 * it only when it opens the line.
 * @hime5 fumx.suppressions.line-start-column
 */
const LINE_START = 0;

/**
 * Kinds of suppression comment: for the same line, the next line, the whole file, or opening and
 * closing a range.
 */
type Kind = "ignore" | "ignore-next-line" | "ignore-file" | "disable" | "enable";

/** A suppression comment found in a song, with its position, kind and the rules it names. */
interface Directive {
  readonly line: number;
  readonly column: number;
  readonly kind: Kind;
  readonly rules: readonly string[];
}

/** Position and rule of a finding that may be silenced. */
export interface Suppressed {
  readonly line: number;
  readonly column?: number;
  readonly rule: string;
}

/** Reads the suppression kind from the captured directive word. */
const kindOf = (text: string): Kind =>
  Match.value(text).pipe(
    Match.when("ignore-file", (): Kind => "ignore-file"),
    Match.when("ignore-next-line", (): Kind => "ignore-next-line"),
    Match.when("disable", (): Kind => "disable"),
    Match.when("enable", (): Kind => "enable"),
    Match.orElse((): Kind => "ignore"),
  );

/** Strips the comment markers from a line or block comment, leaving its text. */
const bodyOf = (text: string): string => {
  if (Str.startsWith(BLOCK_START)(text)) {
    return pipe(text, Str.slice(BLOCK_START.length), Str.replace(BLOCK_END, ""), Str.trim);
  }
  return pipe(text, Str.slice(LINE_MARK.length), Str.trim);
};

/** Reads the rule names a suppression comment lists, ignoring the reason after the dashes. */
const rulesOf = (rest: string): readonly string[] =>
  pipe(
    Str.split(` ${rest}`, REASON),
    Arr.head,
    Option.getOrElse(() => ""),
    Str.split(LIST),
    Arr.map(Str.trim),
    Arr.filter(Str.isNonEmpty),
  );

/** Reads a suppression directive from a comment, if the comment is one. */
const directiveOf = (comment: SourceComment): Option.Option<Directive> =>
  pipe(
    groupsOf(DIRECTIVE)(bodyOf(comment.text)),
    Option.map((groups) => ({
      line: comment.line,
      column: comment.column,
      kind: kindOf(groups["kind"] ?? ""),
      rules: rulesOf(groups["rest"] ?? ""),
    })),
  );

/** Tells whether a suppression applies to a rule, where naming no rules applies to all. */
const names =
  (rule: string) =>
  (directive: Directive): boolean =>
    !Arr.isReadonlyArrayNonEmpty(directive.rules) || Arr.contains(directive.rules, rule);

/** Tells whether a suppression opens or closes a range rather than covering a line. */
const isRange = (directive: Directive): boolean =>
  directive.kind === "disable" || directive.kind === "enable";

/** Tells whether a line-scoped or file-scoped suppression silences a finding. */
const coversLine =
  (found: Suppressed) =>
  (directive: Directive): boolean =>
    names(found.rule)(directive) &&
    Match.value(directive.kind).pipe(
      Match.when("ignore-file", () => true),
      Match.when("ignore-next-line", () => directive.line + NEXT === found.line),
      Match.when("ignore", () => directive.line === found.line),
      Match.orElse(() => false),
    );

/** Tells whether a suppression comes before a finding in the song text. */
const isAfter =
  (found: Suppressed) =>
  (directive: Directive): boolean =>
    directive.line < found.line ||
    (directive.line === found.line && directive.column <= (found.column ?? LINE_START));

/** Tells whether the last range comment before a finding for its rule turned checking off. */
const insideRange =
  (directives: readonly Directive[]) =>
  (found: Suppressed): boolean =>
    pipe(
      directives,
      Arr.filter(
        (directive) =>
          isRange(directive) && isAfter(found)(directive) && names(found.rule)(directive),
      ),
      Arr.last,
      Option.exists((directive) => directive.kind === "disable"),
    );

/** Builds a predicate from a song's comments that tells whether a finding is silenced. */
export const suppressionsOf = (
  comments: readonly SourceComment[],
): ((found: Suppressed) => boolean) => {
  const directives = pipe(comments, Arr.map(directiveOf), Arr.getSomes);
  return (found) => pipe(directives, Arr.some(coversLine(found))) || insideRange(directives)(found);
};

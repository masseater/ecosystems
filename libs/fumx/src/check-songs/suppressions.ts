import { groupsOf } from "@r_masseater/node-repo/text";
import { Array as Arr, Match, Option, String as Str, pipe } from "effect";

import type { SourceComment } from "#/read-song/index.ts";

/** @hime5 fumx.suppressions.directive-pattern */
const DIRECTIVE =
  /^fumx-(?<kind>ignore-next-line|ignore-file|ignore|disable|enable)(?:\s(?<rest>[\s\S]*))?$/u;

/** @hime5 fumx.suppressions.reason-separator */
const REASON = /\s-{2,}(?:\s|$)/u;

/** @hime5 fumx.suppressions.line-comment-mark */
const LINE_MARK = "//";

/** @hime5 fumx.suppressions.block-comment-start */
const BLOCK_START = "/*";

/** @hime5 fumx.suppressions.block-comment-end */
const BLOCK_END = "*/";

/** @hime5 fumx.suppressions.rule-list-separator */
const LIST = ",";

/** @hime5 fumx.suppressions.next-line-offset */
const NEXT = 1;

/** @hime5 fumx.suppressions.line-start-column */
const LINE_START = 0;

/** @hime5 fumx.suppressions.kind */
type Kind = "ignore" | "ignore-next-line" | "ignore-file" | "disable" | "enable";

/** @hime5 fumx.suppressions.directive */
interface Directive {
  readonly line: number;
  readonly column: number;
  readonly kind: Kind;
  readonly rules: readonly string[];
}

/** @hime5 fumx.suppressions.suppressed */
export interface Suppressed {
  readonly line: number;
  readonly column?: number;
  readonly rule: string;
}

const kindOf = (text: string): Kind =>
  Match.value(text).pipe(
    Match.when("ignore-file", (): Kind => "ignore-file"),
    Match.when("ignore-next-line", (): Kind => "ignore-next-line"),
    Match.when("disable", (): Kind => "disable"),
    Match.when("enable", (): Kind => "enable"),
    Match.orElse((): Kind => "ignore"),
  );

const bodyOf = (text: string): string => {
  if (Str.startsWith(BLOCK_START)(text)) {
    return pipe(text, Str.slice(BLOCK_START.length), Str.replace(BLOCK_END, ""), Str.trim);
  }
  return pipe(text, Str.slice(LINE_MARK.length), Str.trim);
};

const rulesOf = (rest: string): readonly string[] =>
  pipe(
    Str.split(` ${rest}`, REASON),
    Arr.head,
    Option.getOrElse(() => ""),
    Str.split(LIST),
    Arr.map(Str.trim),
    Arr.filter(Str.isNonEmpty),
  );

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

const names =
  (rule: string) =>
  (directive: Directive): boolean =>
    !Arr.isReadonlyArrayNonEmpty(directive.rules) || Arr.contains(directive.rules, rule);

const isRange = (directive: Directive): boolean =>
  directive.kind === "disable" || directive.kind === "enable";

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

const isAfter =
  (found: Suppressed) =>
  (directive: Directive): boolean =>
    directive.line < found.line ||
    (directive.line === found.line && directive.column <= (found.column ?? LINE_START));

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

export const suppressionsOf = (
  comments: readonly SourceComment[],
): ((found: Suppressed) => boolean) => {
  const directives = pipe(comments, Arr.map(directiveOf), Arr.getSomes);
  return (found) => pipe(directives, Arr.some(coversLine(found))) || insideRange(directives)(found);
};

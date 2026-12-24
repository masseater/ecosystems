import { Array as Arr, Option, Predicate, pipe } from "effect";
import type { Redirect, Redirection } from "unbash";

import type { Variables } from "./expansion.ts";
import { outputOfFile } from "./expansion.ts";
import { documentText, wordText } from "./words.ts";

/** @hime5 dravonel.redirects.write-redirects */
const WRITE_REDIRECTS: ReadonlySet<string> = new Set([">", ">>", ">|", "&>", "&>>"]);

/** @hime5 dravonel.redirects.duplicating-redirect */
const DUPLICATING_REDIRECT = ">&";

/** @hime5 dravonel.redirects.reading-redirect */
const READING_REDIRECT = "<";

/** @hime5 dravonel.redirects.descriptor */
const DESCRIPTOR = /^(?:\d+-?|-)$/u;

const isWriting =
  (variables: Variables) =>
  ({ operator, target }: Redirect): boolean =>
    WRITE_REDIRECTS.has(operator) ||
    (operator === DUPLICATING_REDIRECT &&
      Predicate.isNotUndefined(target) &&
      !DESCRIPTOR.test(wordText(variables)(target)));

export const writeTargets =
  (variables: Variables) =>
  (redirects: readonly Redirection[]): readonly string[] =>
    pipe(
      redirects,
      Arr.flatMap((redirect) => {
        if (redirect.type === "Redirect" && isWriting(variables)(redirect)) {
          return pipe(
            Option.fromNullishOr(redirect.target),
            Option.map(wordText(variables)),
            Option.toArray,
          );
        }
        return [];
      }),
    );

const textOf =
  (variables: Variables) =>
  (redirect: Redirection): Option.Option<string> => {
    if (redirect.type === "HereDoc") {
      return Option.some(documentText(variables)(redirect));
    }
    const target = Option.fromNullishOr(redirect.target);
    if (redirect.type === "HereString") {
      return pipe(target, Option.map(wordText(variables)));
    }
    return pipe(
      target,
      Option.filter(() => redirect.operator === READING_REDIRECT),
      Option.flatMap(({ text }) => outputOfFile(variables, text)),
    );
  };

export const givenText =
  (variables: Variables) =>
  (redirects: readonly Redirection[]): Option.Option<string> =>
    pipe(redirects, Arr.map(textOf(variables)), Arr.getSomes, Arr.last);

import { Array as Arr, Option, Result, String as Str, pipe } from "effect";
import type { Predicate } from "effect";

/** @hime5 agent-effect-plugins.matcher.everything */
const EVERYTHING: ReadonlySet<string> = new Set(["", "*"]);

/** @hime5 agent-effect-plugins.matcher.name-list */
const NAME_LIST = /^[\w ,|-]+$/u;

/** @hime5 agent-effect-plugins.matcher.name-separator */
const NAME_SEPARATOR = /[,|]/u;

type Matches = Predicate.Predicate<string>;

const everything: Matches = () => true;

export const matcherNames = (matcher: string): Option.Option<readonly string[]> =>
  pipe(
    Option.liftPredicate(matcher, (text) => NAME_LIST.test(text)),
    Option.map(Str.split(NAME_SEPARATOR)),
    Option.map(Arr.map(Str.trim)),
  );

const byPattern = (matcher: string): Matches =>
  Result.match(
    Result.try(() => new RegExp(matcher, "u")),
    { onFailure: () => everything, onSuccess: (regex) => (value) => regex.test(value) },
  );

export const matchesOf = (matcher: string): Matches => {
  if (EVERYTHING.has(matcher)) {
    return everything;
  }
  return Option.match(matcherNames(matcher), {
    onNone: () => byPattern(matcher),
    onSome: (names) => (value) => Arr.contains(names, value),
  });
};

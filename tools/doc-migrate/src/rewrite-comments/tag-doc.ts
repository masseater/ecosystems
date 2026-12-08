import { parse as parseJsdoc } from "comment-parser";
import type { Spec } from "comment-parser";
import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 doc-migrate.kept-tags */
const KEPT_TAGS = ["internal", "stability"];

/** @hime5 doc-migrate.valueless-tags */
const VALUELESS_TAGS = ["internal"];

/** @hime5 doc-migrate.tag-mark */
const TAG_MARK = "@";

/** @hime5 doc-migrate.word-separator */
const WORD_SEPARATOR = " ";

/** @hime5 doc-migrate.next-word */
const NEXT = 1;

/** @hime5 doc-migrate.line-break */
export const LINE_BREAK = "\n";

/** @hime5 doc-migrate.tag */
interface Tag {
  readonly name: string;
  readonly value: string;
}

const tagOf = (word: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(word, Str.startsWith(TAG_MARK)),
    Option.map(Str.slice(TAG_MARK.length)),
  );

const wordsOf = (text: string): readonly string[] =>
  pipe(Str.split(text, WORD_SEPARATOR), Arr.filter(Str.isNonEmpty));

const valueAfter = (words: readonly string[], index: number): string =>
  pipe(
    Arr.get(words, index + NEXT),
    Option.filter((next) => Option.isNone(tagOf(next))),
    Option.getOrElse(() => ""),
  );

const valueOf = (name: string, words: readonly string[], index: number): string => {
  if (pipe(VALUELESS_TAGS, Arr.contains(name))) {
    return "";
  }
  return valueAfter(words, index);
};

const tagsIn =
  (known: readonly string[]) =>
  (words: readonly string[]): readonly Tag[] =>
    pipe(
      words,
      Arr.map((word, index) => [word, index] as const),
      Arr.flatMap(([word, index]) =>
        pipe(
          tagOf(word),
          Option.filter((name) => pipe(known, Arr.contains(name))),
          Option.map((name) => ({ name, value: valueOf(name, words, index) })),
          Option.toArray,
        ),
      ),
    );

const tagsOf =
  (known: readonly string[]) =>
  (spec: Spec): readonly Tag[] =>
    tagsIn(known)([`${TAG_MARK}${spec.tag}`, ...wordsOf(spec.name), ...wordsOf(spec.description)]);

const tagText = ({ name, value }: Tag): string =>
  pipe([`${TAG_MARK}${name}`, value], Arr.filter(Str.isNonEmpty), Arr.join(WORD_SEPARATOR));

const blockOf = (indent: string, lines: readonly [string, ...string[]]): string => {
  const [first, ...rest] = lines;
  if (Arr.isReadonlyArrayEmpty(rest)) {
    return `/** ${first} */`;
  }
  return pipe(
    [
      "/**",
      ...pipe(
        lines,
        Arr.map((line) => `${indent} * ${line}`),
      ),
      `${indent} */`,
    ],
    Arr.join(LINE_BREAK),
  );
};

/** @internal */
export const rewrittenDoc =
  (tag: string) =>
  (text: string, indent = ""): Option.Option<string> => {
    const tags = pipe(
      parseJsdoc(text),
      Arr.flatMap((block) => block.tags),
      Arr.flatMap(tagsOf([tag, ...KEPT_TAGS])),
    );
    const concept = pipe(
      tags,
      Arr.findFirst(({ name }) => name === tag),
      Option.toArray,
    );
    const kept = pipe(
      tags,
      Arr.filter(({ name }) => pipe(KEPT_TAGS, Arr.contains(name))),
      Arr.dedupeWith((left, right) => left.name === right.name),
    );
    return Arr.match(pipe([...concept, ...kept], Arr.map(tagText)), {
      onEmpty: () => Option.none(),
      onNonEmpty: (lines) => Option.some(blockOf(indent, lines)),
    });
  };

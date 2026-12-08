import { Array as Arr, Option, String as Str, pipe } from "effect";

export interface DocContent {
  readonly indent: string;
  readonly description: Option.Option<string>;
  readonly existing: Option.Option<string>;
  readonly tag: string;
  readonly concept: Option.Option<string>;
}

interface DocParts {
  readonly body: readonly string[];
  readonly tags: readonly string[];
}

/** @hime5 doc-migrate.line-width The longest line a rendered JSDoc may take, as the formatter of the repositories sets it. */
const LINE_WIDTH = 100;

/** @hime5 doc-migrate.doc-margin The columns that ` * ` takes before the text of a JSDoc line. */
const DOC_MARGIN = 3;

/** @hime5 doc-migrate.minimum-words The fewest words a wrapped line takes, so that a word longer than the width still gets a line. */
const MINIMUM_WORDS = 1;

/** @hime5 doc-migrate.word-gap The columns that the space between two words takes. */
const WORD_GAP = 1;

/** @hime5 doc-migrate.tag-line The start of a line of a JSDoc that begins its tags. */
const TAG_LINE = /^\s*@/u;

/** @hime5 doc-migrate.paragraph-break The paragraph break in a description. */
const PARAGRAPH_BREAK = /\n\s*\n/u;

/** @hime5 doc-migrate.whitespace-run A run of whitespace inside a paragraph. */
const WHITESPACE_RUN = /\s+/u;

/** @hime5 doc-migrate.line-star The stars and space that open a line inside a JSDoc. */
const LINE_STAR = /^\s*\*\s?/u;

const linesOf = (doc: string): readonly string[] =>
  pipe(
    doc,
    Str.replace(/^\/\*\*[^\S\n]*/u, ""),
    Str.replace(/\s*\*\/$/u, ""),
    Str.split("\n"),
    Arr.map((line) => Str.trimEnd(Str.replace(LINE_STAR, "")(line))),
  );

const trimmed = (lines: readonly string[]): readonly string[] =>
  pipe(lines, Arr.dropWhile(Str.isEmpty), Arr.reverse, Arr.dropWhile(Str.isEmpty), Arr.reverse);

const partsOf = (doc: string): DocParts => {
  const lines = linesOf(doc);
  return pipe(
    lines,
    Arr.findFirstIndex((line) => TAG_LINE.test(line)),
    Option.match({
      onNone: (): DocParts => ({ body: trimmed(lines), tags: [] }),
      onSome: (at): DocParts => ({
        body: trimmed(Arr.take(lines, at)),
        tags: trimmed(Arr.drop(lines, at)),
      }),
    }),
  );
};

const fittingCount = (width: number, words: readonly string[]): number => {
  const ends = Arr.drop(
    Arr.scan(words, -WORD_GAP, (length, word) => length + WORD_GAP + word.length),
    MINIMUM_WORDS,
  );
  const fitting = pipe(
    ends,
    Arr.takeWhile((end) => end <= width),
  );
  return Math.max(MINIMUM_WORDS, fitting.length);
};

const wrapWords =
  (width: number) =>
  (words: readonly string[]): readonly string[] => {
    if (Arr.isReadonlyArrayEmpty(words)) {
      return [];
    }
    const count = fittingCount(width, words);
    return Arr.prepend(
      wrapWords(width)(Arr.drop(words, count)),
      Arr.join(Arr.take(words, count), " "),
    );
  };

export const wrapDescription = (description: string, width: number): readonly string[] =>
  pipe(
    Str.split(Str.trim(description), PARAGRAPH_BREAK),
    Arr.map((paragraph) => wrapWords(width)(Str.split(Str.trim(paragraph), WHITESPACE_RUN))),
    Arr.intersperse([""]),
    Arr.flatten,
  );

const isConceptLine =
  (tag: string) =>
  (line: string): boolean =>
    Str.startsWith(`@${tag} `)(Str.trimStart(line));

const starred =
  (indent: string) =>
  (line: string): string => {
    if (Str.isEmpty(line)) {
      return `${indent} *`;
    }
    return `${indent} * ${line}`;
  };

const bodyOf = (
  { indent, description }: DocContent,
  parts: Option.Option<DocParts>,
): readonly string[] =>
  Option.match(description, {
    onNone: () => Option.match(parts, { onNone: () => [], onSome: ({ body }) => body }),
    onSome: (text) => wrapDescription(text, LINE_WIDTH - indent.length - DOC_MARGIN),
  });

const tagsOf = (
  { tag, concept }: DocContent,
  parts: Option.Option<DocParts>,
): readonly string[] => {
  const kept = Option.match(parts, {
    onNone: () => [],
    onSome: ({ tags }) =>
      pipe(
        tags,
        Arr.filter((line) => !isConceptLine(tag)(line)),
      ),
  });
  return Option.match(concept, {
    onNone: () => kept,
    onSome: (id) => Arr.append(kept, `@${tag} ${id}`),
  });
};

export const renderDoc = (content: DocContent): string => {
  const parts = content.existing.pipe(Option.map(partsOf));
  const lines = Arr.appendAll(bodyOf(content, parts), tagsOf(content, parts));
  const single = `/** ${Arr.join(lines, "")} */`;
  if (lines.length === MINIMUM_WORDS && content.indent.length + single.length <= LINE_WIDTH) {
    return single;
  }
  const middle = pipe(lines, Arr.map(starred(content.indent)));
  return Arr.join(["/**", ...middle, `${content.indent} */`], "\n");
};

import { Array as Arr, Option, Result, String as Str, pipe } from "effect";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

/** @hime5 mdlct.skill-document.fence */
const FENCE = "---";

/** @hime5 mdlct.skill-document.line-break */
const LINE_BREAK = "\n";

/** @hime5 mdlct.skill-document.no-offset */
const NO_OFFSET = 0;

/** @hime5 mdlct.skill-document.opening-lines */
const OPENING_LINES = 1;

/**
 * @hime5 mdlct.skill-document.skill-document
 * @internal
 */
export interface SkillDocument {
  readonly frontmatter: Option.Option<Result.Result<unknown, string>>;
  readonly bodyOffset: number;
  readonly tree: Root;
}

/** @hime5 mdlct.skill-document.split */
interface Split {
  readonly yaml: Option.Option<string>;
  readonly body: string;
  readonly bodyOffset: number;
}

const closingFence = (lines: readonly string[]): Option.Option<number> =>
  pipe(
    lines,
    Arr.drop(OPENING_LINES),
    Arr.findFirstIndex((line) => line === FENCE),
    Option.map((index) => index + OPENING_LINES),
    Option.filter(() => pipe(Arr.head(lines), Option.contains(FENCE))),
  );

const splitText = (text: string): Split => {
  const lines = pipe(text, Str.replaceAll("\r\n", LINE_BREAK), Str.split(LINE_BREAK));
  return Option.match(closingFence(lines), {
    onNone: () => ({ yaml: Option.none(), body: text, bodyOffset: NO_OFFSET }),
    onSome: (index) => ({
      yaml: Option.some(
        pipe(lines, Arr.take(index), Arr.drop(OPENING_LINES), Arr.join(LINE_BREAK)),
      ),
      body: pipe(lines, Arr.drop(index + OPENING_LINES), Arr.join(LINE_BREAK)),
      bodyOffset: index + OPENING_LINES,
    }),
  });
};

const reasonOf = (failure: unknown): string =>
  Option.match(
    Option.liftPredicate(failure, (value): value is Error => value instanceof Error),
    {
      onNone: () => String(failure),
      onSome: (error) => error.message,
    },
  );

const parseFrontmatter = (yaml: string): Result.Result<unknown, string> =>
  Result.try({ try: (): unknown => parseYaml(yaml), catch: reasonOf });

/** @internal */
export const readSkillDocument = (text: string): SkillDocument => {
  const split = splitText(text);
  return {
    frontmatter: pipe(split.yaml, Option.map(parseFrontmatter)),
    bodyOffset: split.bodyOffset,
    tree: unified().use(remarkParse).parse(split.body),
  };
};

/**
 * @hime5 mdlct.skill-document.frontmatter-line
 * @internal
 */
export const FRONTMATTER_LINE = 1;

/**
 * @hime5 mdlct.skill-document.positioned
 * @internal
 */
export interface Positioned {
  readonly position?: { readonly start: { readonly line: number } } | undefined;
}

/** @internal */
export const lineOf = (document: SkillDocument, node: Positioned): number =>
  pipe(
    Option.fromNullishOr(node.position),
    Option.map((position) => position.start.line),
    Option.getOrElse(() => FRONTMATTER_LINE),
  ) + document.bodyOffset;

/** @internal */
export const bodyTextOf = (text: string): string => splitText(text).body;

import { Array as Arr, Option, Result, String as Str, pipe } from "effect";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

/**
 * Line that opens and closes YAML frontmatter.
 * @hime5 mdlct.skill-document.fence
 */
const FENCE = "---";

/**
 * Line ending a document is normalized to before splitting.
 * @hime5 mdlct.skill-document.line-break
 */
const LINE_BREAK = "\n";

/**
 * Line shift of a body that has no frontmatter before it.
 * @hime5 mdlct.skill-document.no-offset
 */
const NO_OFFSET = 0;

/**
 * Lines taken by the opening fence of frontmatter.
 * @hime5 mdlct.skill-document.opening-lines
 */
const OPENING_LINES = 1;

/**
 * A parsed skill Markdown file: its frontmatter if any, the Markdown tree of the body and where the
 * body starts.
 * @internal
 */
export interface SkillDocument {
  readonly frontmatter: Option.Option<Result.Result<unknown, string>>;
  readonly bodyOffset: number;
  readonly tree: Root;
}

/** Text of a document cut into its frontmatter YAML and its body. */
interface Split {
  readonly yaml: Option.Option<string>;
  readonly body: string;
  readonly bodyOffset: number;
}

/** Finds the line that ends frontmatter, when the document opens with a fence. */
const closingFence = (lines: readonly string[]): Option.Option<number> =>
  pipe(
    lines,
    Arr.drop(OPENING_LINES),
    Arr.findFirstIndex((line) => line === FENCE),
    Option.map((index) => index + OPENING_LINES),
    Option.filter(() => pipe(Arr.head(lines), Option.contains(FENCE))),
  );

/**
 * Cuts a document into its frontmatter and body, recording how many lines the body is shifted by.
 */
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

/** Message that explains why frontmatter YAML failed to parse. */
const reasonOf = (failure: unknown): string =>
  Option.match(
    Option.liftPredicate(failure, (value): value is Error => value instanceof Error),
    {
      onNone: () => String(failure),
      onSome: (error) => error.message,
    },
  );

/** Reads frontmatter YAML, keeping the parse failure as a reason instead of throwing. */
const parseFrontmatter = (yaml: string): Result.Result<unknown, string> =>
  Result.try({ try: (): unknown => parseYaml(yaml), catch: reasonOf });

/**
 * Parses a skill Markdown file so checks can read its frontmatter and body.
 * @internal
 */
export const readSkillDocument = (text: string): SkillDocument => {
  const split = splitText(text);
  return {
    frontmatter: pipe(split.yaml, Option.map(parseFrontmatter)),
    bodyOffset: split.bodyOffset,
    tree: unified().use(remarkParse).parse(split.body),
  };
};

/**
 * Line findings fall back to when a node carries no position.
 * @internal
 * @hime5 mdlct.skill-document.frontmatter-line
 */
export const FRONTMATTER_LINE = 1;

/**
 * Any Markdown node that may know where in the file it starts.
 * @internal
 */
export interface Positioned {
  readonly position?: { readonly start: { readonly line: number } } | undefined;
}

/**
 * File line of a Markdown node, counting the frontmatter lines above the body.
 * @internal
 */
export const lineOf = (document: SkillDocument, node: Positioned): number =>
  pipe(
    Option.fromNullishOr(node.position),
    Option.map((position) => position.start.line),
    Option.getOrElse(() => FRONTMATTER_LINE),
  ) + document.bodyOffset;

/**
 * Text of a document without its frontmatter.
 * @internal
 */
export const bodyTextOf = (text: string): string => splitText(text).body;

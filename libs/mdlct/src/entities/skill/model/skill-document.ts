import { Array as Arr, Option, Result, String as Str, pipe } from "effect";
import type { Root } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

const FENCE = "---";
const LINE_BREAK = "\n";
const NO_OFFSET = 0;

/** @internal */
export interface SkillDocument {
  readonly frontmatter: Option.Option<Result.Result<unknown, string>>;
  readonly bodyOffset: number;
  readonly tree: Root;
}

interface Split {
  readonly yaml: Option.Option<string>;
  readonly body: string;
  readonly bodyOffset: number;
}

const splitText = (text: string): Split => {
  const lines = pipe(text, Str.replaceAll("\r\n", LINE_BREAK), Str.split(LINE_BREAK));
  const closing = pipe(
    lines,
    Arr.findFirstIndex((line, index) => index > 0 && line === FENCE),
  );
  return Option.match(
    Option.filter(closing, () => Arr.head(lines).pipe(Option.contains(FENCE))),
    {
      onNone: () => ({ yaml: Option.none(), body: text, bodyOffset: NO_OFFSET }),
      onSome: (index) => ({
        yaml: Option.some(pipe(lines, Arr.take(index), Arr.drop(1), Arr.join(LINE_BREAK))),
        body: pipe(lines, Arr.drop(index + 1), Arr.join(LINE_BREAK)),
        bodyOffset: index + 1,
      }),
    },
  );
};

const reasonOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure);

const parseFrontmatter = (yaml: string): Result.Result<unknown, string> =>
  Result.try({ try: () => parseYaml(yaml) as unknown, catch: reasonOf });

/** @internal */
export const readSkillDocument = (text: string): SkillDocument => {
  const split = splitText(text);
  return {
    frontmatter: Option.map(split.yaml, parseFrontmatter),
    bodyOffset: split.bodyOffset,
    tree: unified().use(remarkParse).parse(split.body),
  };
};

/** @internal */
export const FRONTMATTER_LINE = 1;

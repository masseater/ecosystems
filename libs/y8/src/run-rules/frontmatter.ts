import { Array as Arr, Option, Predicate, pipe } from "effect";
import { fromMarkdown } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { frontmatter } from "micromark-extension-frontmatter";
import { parse } from "yaml";

import type { Frontmatter } from "#/config/index.ts";

/** @hime5 y8.frontmatter.kind */
const FRONTMATTER_KIND = "yaml";

/** @hime5 y8.frontmatter.start */
const START = 0;

const extractFrontmatter = (text: string): Option.Option<string> => {
  const tree = fromMarkdown(text, {
    extensions: [frontmatter([FRONTMATTER_KIND])],
    mdastExtensions: [frontmatterFromMarkdown([FRONTMATTER_KIND])],
  });
  return pipe(
    Arr.head(tree.children),
    Option.flatMap((node) => {
      if (
        node.type !== FRONTMATTER_KIND ||
        Predicate.isUndefined(node.position) ||
        node.position.start.offset !== START
      ) {
        return Option.none();
      }
      return Option.some(node.value);
    }),
  );
};

const parsed = (body: string): Option.Option<unknown> =>
  Option.liftThrowable((): unknown => parse(body))();

export const frontmatterOf = (text: string): Frontmatter | undefined =>
  pipe(
    extractFrontmatter(text),
    Option.flatMap(parsed),
    Option.filter(Predicate.isObject),
    Option.getOrUndefined,
  );

import { Array as Arr, pipe } from "effect";
import type { Definition, Link } from "mdast";
import { visit } from "unist-util-visit";

import { isSkillUrl } from "./reference.ts";
import { lineOf } from "./skill-document.ts";
import type { SkillDocument } from "./skill-document.ts";

/** @internal */
export interface LinkTarget {
  readonly url: string;
  readonly line: number;
}

/** @internal */
export const linksOf = (document: SkillDocument): readonly LinkTarget[] => {
  const found: LinkTarget[] = [];
  const add = (linked: Link | Definition): void => {
    found.push({ url: linked.url, line: lineOf(document, linked) });
  };
  visit(document.tree, "link", add);
  visit(document.tree, "definition", add);
  return found;
};

/** @internal */
export const skillUrlsOf = (document: SkillDocument): readonly string[] =>
  pipe(
    linksOf(document),
    Arr.map((target) => target.url),
    Arr.filter(isSkillUrl),
  );

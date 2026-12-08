import type { Definition, Link } from "mdast";
import { visit } from "unist-util-visit";

import { lineOf } from "./skill-document.ts";
import type { SkillDocument } from "./skill-document.ts";

/**
 * Where a link in a skill points and the file line it is written on.
 * @internal
 */
export interface LinkTarget {
  readonly url: string;
  readonly line: number;
}

/**
 * Collects every inline link and link definition in a skill document with its line.
 * @internal
 */
export const linksOf = (document: SkillDocument): readonly LinkTarget[] => {
  const found: LinkTarget[] = [];
  const add = (linked: Link | Definition): void => {
    found.push({ url: linked.url, line: lineOf(document, linked) });
  };
  visit(document.tree, "link", add);
  visit(document.tree, "definition", add);
  return found;
};

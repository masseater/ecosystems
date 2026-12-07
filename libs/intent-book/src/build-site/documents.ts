import { Array as Arr, pipe, String as Str } from "effect";
import type { Element } from "hast";

import { routeOf } from "#/book/index.ts";
import type { Book, Skill } from "#/book/index.ts";
import type { LinkResolver } from "#/render-markdown.ts";
import type { SiteFile } from "#/site-file.ts";

import { fileOf, referencePath, sourcePath } from "./links.ts";
import { referenceMain, skillMain } from "./pages.ts";
import type { SkillPage } from "./pages.ts";
import type { Current } from "./shell.ts";

/**
 * What every page of one book needs to know while it is built: all books, the current book, its
 * slug and base path, and how to resolve links from a document.
 */
export interface BookContext {
  readonly books: readonly Book[];
  readonly book: Book;
  readonly slug: string;
  readonly base: string;
  readonly resolveFrom: (document: string) => LinkResolver;
}

/**
 * One page of a book, either a skill or one of its references, with the Markdown it renders, where
 * it lives on the site and the raw file served beside it.
 */
export interface Document {
  readonly skill: Skill;
  readonly body: string;
  readonly from: string;
  readonly fallbackTitle: string;
  readonly current: Current;
  readonly route: string;
  readonly main: (input: SkillPage) => readonly Element[];
  readonly raw: SiteFile;
  readonly searchName: string;
  readonly lead: string;
}

/** An extra Markdown file a skill ships next to its SKILL.md. */
type Reference = Skill["references"][number];

/**
 * Matches the .md extension so a reference file without a heading gets its file name as the title.
 * @hime5 intent-book.documents.markdown-suffix
 */
const MARKDOWN_SUFFIX = /\.md$/u;

/** Builds the page of a skill's own SKILL.md, using the skill description as the search lead. */
const skillDocument = (context: BookContext, skill: Skill): Document => ({
  skill,
  body: skill.body,
  from: sourcePath(skill),
  fallbackTitle: skill.name,
  current: { kind: "skill", skill },
  route: routeOf(context.slug, { kind: "skill", name: skill.name }),
  main: skillMain,
  raw: {
    path: fileOf(routeOf(context.slug, { kind: "source", name: skill.name })),
    content: skill.text,
  },
  searchName: skill.name,
  lead: skill.description,
});

/** Builds the page of one reference file of a skill, served under the skill's route. */
const referenceDocument =
  (context: BookContext, skill: Skill) =>
  (reference: Reference): Document => {
    const path = referencePath({ skill, file: reference.file });
    return {
      skill,
      body: reference.text,
      from: path,
      fallbackTitle: Str.replace(MARKDOWN_SUFFIX, "")(reference.file),
      current: { kind: "reference", skill, file: reference.file },
      route: routeOf(context.slug, { kind: "reference", name: skill.name, file: reference.file }),
      main: referenceMain,
      raw: { path: `${context.slug}/${path}`, content: reference.text },
      searchName: path,
      lead: "",
    };
  };

/** Lists every page a skill produces: the skill page first, then one per reference. */
export const documentsOf =
  (context: BookContext) =>
  (skill: Skill): readonly Document[] => {
    const references = pipe(skill.references, Arr.map(referenceDocument(context, skill)));
    return Arr.prepend(references, skillDocument(context, skill));
  };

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

/** @hime5 intent-book.documents.book-context */
export interface BookContext {
  readonly books: readonly Book[];
  readonly book: Book;
  readonly slug: string;
  readonly base: string;
  readonly resolveFrom: (document: string) => LinkResolver;
}

/** @hime5 intent-book.documents.document */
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

type Reference = Skill["references"][number];

/** @hime5 intent-book.documents.markdown-suffix */
const MARKDOWN_SUFFIX = ".md";

/** @hime5 intent-book.documents.start */
const ZERO = 0;

const stripMarkdownSuffix = (file: string): string => {
  if (Str.endsWith(MARKDOWN_SUFFIX)(file)) {
    return Str.slice(ZERO, file.length - MARKDOWN_SUFFIX.length)(file);
  }
  return file;
};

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

const referenceDocument =
  (context: BookContext, skill: Skill) =>
  (reference: Reference): Document => {
    const path = referencePath({ skill, file: reference.file });
    return {
      skill,
      body: reference.text,
      from: path,
      fallbackTitle: stripMarkdownSuffix(reference.file),
      current: { kind: "reference", skill, file: reference.file },
      route: routeOf(context.slug, { kind: "reference", name: skill.name, file: reference.file }),
      main: referenceMain,
      raw: { path: `${context.slug}/${path}`, content: reference.text },
      searchName: path,
      lead: "",
    };
  };

export const documentsOf =
  (context: BookContext) =>
  (skill: Skill): readonly Document[] => {
    const references = pipe(skill.references, Arr.map(referenceDocument(context, skill)));
    return Arr.prepend(references, skillDocument(context, skill));
  };

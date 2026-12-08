import { groupedUnder } from "@r_masseater/lint-host/collections";
import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Element, Root as HtmlRoot } from "hast";
import { fromHtml } from "hast-util-from-html";
import type { Heading, Root, RootContent, Table, TableRow } from "mdast";
import { toString as textOf } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";

/**
 * Number of leading rows in a Markdown table that hold column titles rather than data.
 * @hime5 fu4.markdown.header-rows
 */
const HEADER_ROWS = 1;

/**
 * Child count of a table cell holding exactly one inline element, the shape that marks a code-only
 * cell.
 * @hime5 fu4.markdown.single-child
 */
const SINGLE = 1;

/** Content under one Markdown heading, with its title and depth, up to the next heading. */
export interface Section {
  readonly title: string;
  readonly depth: number;
  readonly nodes: readonly RootContent[];
}

/** Parses GitHub-flavored Markdown, including tables, into a syntax tree. */
export const parseMarkdown = (source: string): Root =>
  unified().use(remarkParse).use(remarkGfm).parse(source);

/** Parses an HTML fragment embedded in docs into a syntax tree. */
export const parseHtml = (source: string): HtmlRoot => fromHtml(source, { fragment: true });

/** Plain text of every cell in a table row. */
export const cellsOf = (row: TableRow): readonly string[] =>
  pipe(
    row.children,
    Arr.map((cell) => textOf(cell)),
  );

/** Reads the cell at a column when it holds nothing but inline code, returning that code. */
export const codeAt =
  (column: number) =>
  (row: TableRow): Option.Option<string> =>
    pipe(
      Arr.get(row.children, column),
      Option.filter((cell) => cell.children.length === SINGLE),
      Option.flatMap((cell) => Arr.head(cell.children)),
      Option.filter((child) => child.type === "inlineCode"),
      Option.map((child) => textOf(child)),
    );

/** Data rows of a table, skipping its title row. */
export const bodyRows = (table: Table): readonly TableRow[] =>
  pipe(table.children, Arr.drop(HEADER_ROWS));

/** Narrows a Markdown node to a heading when it is one. */
const asHeading = (node: RootContent): Option.Option<Heading> =>
  Option.liftPredicate(node, (candidate): candidate is Heading => candidate.type === "heading");

/**
 * Groups top-level nodes under the heading that precedes them, starting a new group at every
 * heading.
 */
const sectionsUnder = groupedUnder(asHeading)(
  (_heading, next: RootContent) => next.type === "heading",
);

/** Splits a Markdown document into the parts under each heading. */
export const sections = (root: Root): readonly Section[] =>
  pipe(
    sectionsUnder(root.children),
    Arr.map(({ head, items }) => ({ title: textOf(head), depth: head.depth, nodes: items })),
  );

/** Tables found directly under one heading. */
export const tablesOf = (section: Section): readonly Table[] =>
  pipe(
    section.nodes,
    Arr.filter((node): node is Table => node.type === "table"),
  );

/** Finds the part of a document under the heading with a given title. */
export const sectionTitled =
  (title: string) =>
  (root: Root): Option.Option<Section> =>
    pipe(
      sections(root),
      Arr.findFirst((section) => section.title === title),
    );

/** Collects every inline code value inside a node, in document order. */
export const inlineCodes = (node: RootContent): readonly string[] => {
  const found: string[] = [];
  visit(node, "inlineCode", (code) => {
    found.push(code.value);
  });
  return found;
};

/**
 * Joins the raw HTML and text inside a node, so markup embedded in Markdown can be parsed again.
 */
export const htmlOf = (node: RootContent): string => {
  const found: string[] = [];
  visit(node, (child) => {
    if (child.type === "html" || child.type === "text") {
      found.push(child.value);
    }
  });
  return Arr.join(found, "");
};

/** Trimmed visible text of an HTML element. */
export const textOfHtml = (node: Element): string => Str.trim(textOf(node));

/**
 * Splits comma-separated docs text into lowercase sorted entries, dropping blanks and the word
 * none.
 */
export const listOf = (text: string): readonly string[] =>
  pipe(
    Str.split(Str.trim(text), ","),
    Arr.map((part) => Str.toLowerCase(Str.trim(part))),
    Arr.filter((part) => Str.isNonEmpty(part) && part !== "none"),
    Arr.sortBy(Str.Order),
  );

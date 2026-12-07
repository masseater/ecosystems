import { Array as Arr, Boolean as Bool, pipe, Record as Rec, String as Str } from "effect";
import type { Element } from "hast";
import { h } from "hastscript";

import { groupSkills, routeOf } from "#/book/index.ts";
import type { Book, Group, Skill } from "#/book/index.ts";
import { charset, htmlDocument, when } from "#/html.ts";
import type { Heading } from "#/render-markdown.ts";

import { SCRIPT_PATH, STYLE_PATH } from "./asset-paths.ts";
import { withBase } from "./links.ts";

/**
 * Which page of a book is being rendered, used to highlight it and open its group in the sidebar.
 */
export type Current =
  | { readonly kind: "overview" }
  | { readonly kind: "skill"; readonly skill: Skill }
  | { readonly kind: "reference"; readonly skill: Skill; readonly file: string };

/** Everything the page frame needs: the books, the current page, its content and its outline. */
export interface Shell {
  readonly base: string;
  readonly books: readonly Book[];
  readonly book: Book;
  readonly title: string;
  readonly description: string;
  readonly current: Current;
  readonly main: readonly Element[];
  readonly headings: readonly Heading[];
}

/**
 * Path data of the hamburger glyph on the navigation toggle.
 * @hime5 intent-book.shell.icon-bars
 */
const ICON_BARS = ["M3 6h18", "M3 12h18", "M3 18h18"];

/**
 * Path data of the half-filled circle glyph on the theme toggle.
 * @hime5 intent-book.shell.icon-contrast
 */
const ICON_CONTRAST = ["M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z", "M12 3v18"];

/**
 * Width and height in pixels of the toolbar glyphs.
 * @hime5 intent-book.shell.icon-size
 */
const ICON_SIZE = "18";

/**
 * Book count at which the sidebar hides its switcher between books.
 * @hime5 intent-book.shell.single-book
 */
const SINGLE_BOOK = 1;

/**
 * Folder prefix removed from reference file names in the sidebar.
 * @hime5 intent-book.shell.references-prefix
 */
const REFERENCES_PREFIX = /^references\//u;

/**
 * File extension removed from reference file names in the sidebar.
 * @hime5 intent-book.shell.markdown-suffix
 */
const MARKDOWN_SUFFIX = /\.md$/u;

/** Makes one SVG path from its drawing data. */
const stroke = (data: string): Element => h("path", Rec.singleton("d", data));

/** Draws a toolbar glyph from its path strokes. */
const icon = (strokes: readonly string[]): Element => {
  const paths = pipe(strokes, Arr.map(stroke));
  return h(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: ICON_SIZE,
      height: ICON_SIZE,
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      ariaHidden: "true",
    },
    paths,
  );
};

/** Attributes that tell assistive technology a link points at the page being shown. */
const currentMark = (active: boolean): Readonly<Record<string, string>> =>
  Bool.match(active, { onTrue: () => ({ ariaCurrent: "page" }), onFalse: () => ({}) });

/** Address of a book's overview page under the site's base path. */
const overviewRoute = (shell: Shell, book: Book): string =>
  withBase(shell.base)(routeOf(book.name, { kind: "overview" }));

/** Tells whether the page belongs to a skill, so its references stay expanded. */
const isCurrentSkill = (current: Current, skill: Skill): boolean =>
  current.kind !== "overview" && current.skill.name === skill.name;

/** Tells whether the page is a skill's own page. */
const isActiveSkill = (current: Current, skill: Skill): boolean =>
  current.kind === "skill" && current.skill.name === skill.name;

/** Tells whether the page is one reference file of a skill. */
const isActiveReference = (current: Current, skill: Skill, file: string): boolean =>
  current.kind === "reference" && current.skill.name === skill.name && current.file === file;

/** Sidebar link to a skill's page, marked when it is open. */
const skillLink = (shell: Shell, skill: Skill): Element => {
  const route = routeOf(shell.book.name, { kind: "skill", name: skill.name });
  const mark = currentMark(isActiveSkill(shell.current, skill));
  return h("a", { href: withBase(shell.base)(route), ...mark }, skill.name);
};

/** Short name of a reference file as shown in the sidebar. */
const referenceLabel = (file: string): string =>
  pipe(file, Str.replace(REFERENCES_PREFIX, ""), Str.replace(MARKDOWN_SUFFIX, ""));

/** Sidebar link to one reference file of a skill, marked when it is open. */
const referenceLink = (shell: Shell, skill: Skill, file: string): Element => {
  const route = routeOf(shell.book.name, { kind: "reference", name: skill.name, file });
  const mark = currentMark(isActiveReference(shell.current, skill, file));
  return h("a", { href: withBase(shell.base)(route), ...mark }, referenceLabel(file));
};

/** Nested sidebar list of a skill's reference files. */
const referenceList = (shell: Shell, skill: Skill): Element => {
  const items = pipe(
    skill.references,
    Arr.map((reference) => h("li", [referenceLink(shell, skill, reference.file)])),
  );
  return h("ul", { class: "children" }, items);
};

/**
 * Collapsible sidebar entry for a skill that has reference files, open when the page belongs to it.
 */
const skillWithReferences = (shell: Shell, skill: Skill): Element => {
  const summary = h("summary", [skillLink(shell, skill)]);
  const open = isCurrentSkill(shell.current, skill);
  return h("li", [h("details", { open }, [summary, referenceList(shell, skill)])]);
};

/** Sidebar entry for a skill, collapsible only when it has references. */
const skillItem = (shell: Shell, skill: Skill): Element =>
  Bool.match(Arr.isReadonlyArrayEmpty(skill.references), {
    onTrue: () => h("li", [skillLink(shell, skill)]),
    onFalse: () => skillWithReferences(shell, skill),
  });

/** Entry of the book switcher leading to that book's overview. */
const bookEntry = (shell: Shell, book: Book): Element =>
  h("li", [h("a", { href: overviewRoute(shell, book) }, book.name)]);

/** Menu for moving between books, shown only when the site holds more than one. */
const bookSwitch = (shell: Shell): readonly Element[] => {
  const entries = pipe(
    shell.books,
    Arr.map((book) => bookEntry(shell, book)),
  );
  const summary = h("summary", [h("strong", shell.book.name)]);
  return when(shell.books.length !== SINGLE_BOOK)(() => [
    h("details", { class: "book-switch" }, [summary, h("ul", entries)]),
  ]);
};

/** Sidebar link to the current book's overview. */
const overviewItem = (shell: Shell): Element => {
  const mark = currentMark(shell.current.kind === "overview");
  return h("li", [h("a", { href: overviewRoute(shell, shell.book), ...mark }, "Overview")]);
};

/** Collapsible sidebar section listing the skills of one type. */
const skillGroup = (shell: Shell, group: Group): Element => {
  const items = pipe(
    group.skills,
    Arr.map((skill) => skillItem(shell, skill)),
  );
  return h("details", { class: "group", open: true }, [h("summary", group.type), h("ul", items)]);
};

/** Navigation column with the book switcher, overview link and skills grouped by type. */
const sidebar = (shell: Shell): Element => {
  const groups = pipe(
    groupSkills(shell.book.skills),
    Arr.map((group) => skillGroup(shell, group)),
  );
  return h("nav", { class: "side", ariaLabel: "Skills" }, [
    ...bookSwitch(shell),
    h("ul", [overviewItem(shell)]),
    ...groups,
  ]);
};

/** Outline entry jumping to a heading, indented by its depth. */
const tocEntry = (heading: Heading): Element =>
  h("li", { class: `depth-${heading.depth}` }, [h("a", { href: `#${heading.id}` }, heading.text)]);

/** Outline of the page under its "On this page" caption. */
const tocList = (headings: readonly Heading[]): Element => {
  const entries = pipe(headings, Arr.map(tocEntry));
  return h("div", [h("h2", "On this page"), h("ul", entries)]);
};

/** Right-hand column with the page outline, left empty when there are no headings. */
const tableOfContents = (headings: readonly Heading[]): Element =>
  h("aside", { class: "toc", ariaLabel: "On this page" }, [
    Bool.match(Arr.isReadonlyArrayEmpty(headings), {
      onTrue: () => h("span"),
      onFalse: () => tocList(headings),
    }),
  ]);

/**
 * Toolbar button carrying a glyph, an accessible label and the data marker the script hooks into.
 */
const iconButton = (
  label: string,
  marker: Readonly<Record<string, string>>,
  glyph: Element,
): Element =>
  h("button", { class: "icon-button", type: "button", ariaLabel: label, ...marker }, [glyph]);

/** Header with the navigation toggle, book name and version, search opener and theme toggle. */
const topBar = (shell: Shell): Element => {
  const brand = h("a", { class: "brand", href: overviewRoute(shell, shell.book) }, [
    shell.book.name,
    h("small", `v${shell.book.version}`),
  ]);
  const search = h("button", { class: "search-open", type: "button", dataSearchOpen: "" }, [
    h("span", "Search"),
    h("kbd", "Ctrl K"),
  ]);
  return h("header", { class: "top" }, [
    iconButton("Toggle navigation", { dataNavToggle: "" }, icon(ICON_BARS)),
    brand,
    h("span", { class: "grow" }),
    search,
    iconButton("Toggle theme", { dataThemeToggle: "" }, icon(ICON_CONTRAST)),
  ]);
};

/** Dialog where readers type to search skills, filled by the site script. */
const searchDialog = (): Element => {
  const input = h("input", {
    type: "search",
    placeholder: "Search skills",
    ariaLabel: "Search skills",
    autocomplete: "off",
  });
  return h("dialog", { class: "search", ariaLabel: "Search" }, [input, h("ul")]);
};

/** Browser tab title, adding the book name unless the page is the book itself. */
const pageTitle = (shell: Shell): string =>
  Bool.match(shell.title === shell.book.name, {
    onTrue: () => shell.title,
    onFalse: () => `${shell.title} · ${shell.book.name}`,
  });

/** Head elements of a page: metadata, title, stylesheet and script. */
const headOf = (shell: Shell): readonly Element[] => [
  charset(),
  h("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
  h("meta", { name: "intent-book-base", content: shell.base }),
  h("meta", { name: "description", content: shell.description }),
  h("title", pageTitle(shell)),
  h("link", { rel: "stylesheet", href: `${shell.base}${STYLE_PATH}` }),
  h("script", { src: `${shell.base}${SCRIPT_PATH}`, defer: true }),
];

/** Three-column body of sidebar, article and outline. */
const layout = (shell: Shell): Element =>
  h("div", { class: "shell" }, [
    sidebar(shell),
    h("main", [h("article", [...shell.main])]),
    tableOfContents(shell.headings),
  ]);

/** Renders a full HTML page placing content inside the site's navigation frame. */
export const renderShell = (shell: Shell): string =>
  htmlDocument({
    head: headOf(shell),
    body: [topBar(shell), layout(shell), searchDialog()],
  });

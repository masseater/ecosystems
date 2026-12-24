import { Array as Arr, Option, pipe } from "effect";

import { EMPTY, el, optional, raw, renderChild } from "#/document/index.ts";
import type { Child, Html } from "#/document/index.ts";

import type { TocEntry } from "./headings.ts";

/** @hime5 calduren.site.page.nav-item */
export interface NavItem {
  readonly title: string;
  readonly file: string;
  readonly children: readonly NavItem[];
}

/** @hime5 calduren.site.page.nav-group */
export interface NavGroup {
  readonly title: Option.Option<string>;
  readonly items: readonly NavItem[];
}

/** @hime5 calduren.site.page.link */
export interface Link {
  readonly title: string;
  readonly file: string;
}

/** @hime5 calduren.site.page.page-props */
export interface PageProps {
  readonly docTitle: string;
  readonly pageTitle: string;
  readonly titleId: Option.Option<string>;
  readonly standalone: boolean;
  readonly groups: readonly NavGroup[];
  readonly current: string;
  readonly trail: readonly string[];
  readonly toc: readonly TocEntry[];
  readonly body: Html;
  readonly prev: Option.Option<Link>;
  readonly next: Option.Option<Link>;
  readonly style: string;
  readonly script: string;
  readonly fonts: string;
}

/** @hime5 calduren.site.page.sidebar-id */
const SIDEBAR_ID = "nav:sidebar";
/** @hime5 calduren.site.page.icon-paths */
const ICON_PATHS = { panel: "M4 5h16v14H4z M9 5v14", chevron: "M9 6l6 6-6 6" } as const;
/** @hime5 calduren.site.page.icon-size */
const ICON_SIZE = 18;
/** @hime5 calduren.site.page.first */
const FIRST = 0;

const Icon = (name: keyof typeof ICON_PATHS): Html =>
  el(
    "svg",
    {
      class: `icon icon-${name}`,
      viewBox: "0 0 24 24",
      width: ICON_SIZE,
      height: ICON_SIZE,
      "aria-hidden": "true",
    },
    raw(
      `<path d="${ICON_PATHS[name]}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
    ),
  );

const NavList = (items: readonly NavItem[], current: string): Html => {
  const entry = (item: NavItem): Html => {
    const here = Option.liftPredicate("page", () => item.file === current);
    const link = el("a", { href: item.file, ...optional("aria-current", here) }, item.title);
    if (Arr.isReadonlyArrayEmpty(item.children)) {
      return el("li", {}, link);
    }
    return el("li", {}, link, NavList(item.children, current));
  };
  return el("ul", {}, pipe(items, Arr.map(entry)));
};

const Sidebar = (groups: readonly NavGroup[], current: string): Html => {
  const section = (group: NavGroup): Html => {
    const heading = Option.match(group.title, {
      onNone: () => EMPTY,
      onSome: (title) => el("h2", {}, title),
    });
    return el("section", { class: "nav-group" }, heading, NavList(group.items, current));
  };
  return el(
    "nav",
    { class: "sidebar", id: SIDEBAR_ID, "aria-label": "ページ一覧" },
    pipe(groups, Arr.map(section)),
  );
};

const crumb = (text: string, index: number): Html => {
  if (index === FIRST) {
    return el("li", {}, text);
  }
  return el("li", {}, Icon("chevron"), text);
};

const Breadcrumb = (trail: readonly string[]): Html => {
  if (Arr.isReadonlyArrayEmpty(trail)) {
    return EMPTY;
  }
  return el("ol", { class: "breadcrumb", "aria-label": "現在地" }, pipe(trail, Arr.map(crumb)));
};

const tocItem = (entry: TocEntry): Html =>
  el("li", { class: `toc-l${entry.level}` }, el("a", { href: `#${entry.id}` }, entry.text));

const Toc = (entries: readonly TocEntry[], compact: boolean): Html => {
  if (Arr.isReadonlyArrayEmpty(entries)) {
    return EMPTY;
  }
  const list = el("ul", {}, pipe(entries, Arr.map(tocItem)));
  if (compact) {
    return el("details", { class: "toc-compact" }, el("summary", {}, "このページ"), list);
  }
  return el(
    "nav",
    { class: "toc", "aria-label": "このページ" },
    el("p", { class: "toc-label" }, "このページ"),
    list,
  );
};

const PagerCard = (link: Option.Option<Link>, label: string, rel: string): Html =>
  Option.match(link, {
    onNone: () => el("span", { class: "pager-gap" }),
    onSome: (found) =>
      el(
        "a",
        { class: `pager-${rel}`, href: found.file, rel },
        el("span", { class: "pager-label" }, label),
        el("span", { class: "pager-title" }, found.title),
      ),
  });

const Pager = (prev: Option.Option<Link>, next: Option.Option<Link>): Html =>
  el(
    "nav",
    { class: "pager", "aria-label": "前後のページ" },
    PagerCard(prev, "前へ", "prev"),
    PagerCard(next, "次へ", "next"),
  );

const headOf = (props: PageProps): readonly Html[] => {
  const title = pipe(
    Option.liftPredicate(props.docTitle, () => props.current === "index.html"),
    Option.getOrElse(() => `${props.pageTitle} | ${props.docTitle}`),
  );
  return [
    el("title", {}, title),
    el("meta", { name: "claude:viewport-fit-sides", content: "cover" }),
    el("link", { rel: "preconnect", href: "https://fonts.googleapis.com" }),
    el("link", { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: true }),
    el("link", { rel: "stylesheet", href: props.fonts }),
    el("style", {}, raw(props.style)),
    el("script", {}, raw(props.script)),
  ];
};

const topbarOf = (props: PageProps): Html =>
  el(
    "header",
    { class: "topbar" },
    el(
      "button",
      {
        type: "button",
        class: "sidebar-toggle",
        "aria-controls": SIDEBAR_ID,
        "aria-expanded": "true",
        "aria-label": "サイドバー",
      },
      Icon("panel"),
    ),
    el("a", { class: "doc-title", href: "index.html" }, props.docTitle),
  );

const articleOf = (props: PageProps): Html =>
  el(
    "article",
    { class: "article" },
    Breadcrumb(props.trail),
    el("h1", optional("id", props.titleId), props.pageTitle),
    Toc(props.toc, true),
    el("div", { class: "prose" }, props.body),
    Pager(props.prev, props.next),
  );

const contentOf = (props: PageProps): readonly Html[] => [
  topbarOf(props),
  el(
    "div",
    { class: "shell" },
    Sidebar(props.groups, props.current),
    el("div", { class: "scrim", "aria-hidden": "true" }),
    el("main", { class: "main" }, articleOf(props)),
    el("aside", { class: "toc-column" }, Toc(props.toc, false)),
  ),
];

const documentOf = (head: readonly Child[], content: readonly Child[]): Html => {
  const viewport = "width=device-width, initial-scale=1, viewport-fit=cover";
  const headElement = el(
    "head",
    {},
    el("meta", { charset: "utf8" }),
    el("meta", { name: "viewport", content: viewport }),
    head,
  );
  return el("html", { lang: "ja" }, headElement, el("body", {}, content));
};

export const Page = (props: PageProps): Html => {
  const head = headOf(props);
  const content = contentOf(props);
  if (!props.standalone) {
    return raw(pipe([...head, ...content], Arr.map(renderChild), Arr.join("\n")));
  }
  return raw(`<!doctype html>\n${renderChild(documentOf(head, content))}`);
};

import { Array as Arr, Equal, Option, String as Str, pipe } from "effect";
import { parseFragment } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

import { FONTS, escape } from "#/document/index.ts";

import { ICON, DECK_SCRIPT, DECK_STYLE } from "./chrome.ts";
import type { Deck, Slide } from "./deck.ts";

/** @hime5 calduren.slides.render.numbered */
interface Numbered {
  readonly slide: Slide;
  readonly number: number;
}

/** @hime5 calduren.slides.render.nav-section */
interface NavSection {
  readonly title: Option.Option<string>;
  readonly items: readonly Numbered[];
}

/** @hime5 calduren.slides.render.next */
const NEXT = 1;

/** @hime5 calduren.slides.render.blocks */
const BLOCKS: ReadonlySet<string> = new Set([
  "blockquote",
  "dd",
  "div",
  "dl",
  "dt",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "tr",
  "ul",
]);
/** @hime5 calduren.slides.render.blank-lines */
const BLANK_LINES = /\n(?:[ \t]*\n)+[ \t]*/gu;

const laidOut = (tagName: string, text: string): string => {
  if (tagName === "br") {
    return "\n";
  }
  if (tagName === "li") {
    return `\n- ${Str.trim(text)}\n`;
  }
  if (BLOCKS.has(tagName)) {
    return `\n\n${Str.trim(text)}\n\n`;
  }
  return text;
};

const extractText = (node: DefaultTreeAdapterTypes.ParentNode): string =>
  pipe(
    node.childNodes,
    Arr.map((child) => {
      if ("value" in child) {
        return child.value;
      }
      if ("tagName" in child) {
        return laidOut(child.tagName, extractText(child));
      }
      return "";
    }),
    Arr.join(""),
  );

const textOf = (html: string): string =>
  pipe(extractText(parseFragment(html)), Str.replaceAll(BLANK_LINES, "\n\n"), Str.trim);

export const script = (deck: Deck): string => {
  const parts = pipe(
    deck.slides,
    Arr.map((slide, index) => `## ${index + NEXT}. ${slide.title}\n\n${textOf(slide.notes)}`),
  );
  return `# ${deck.title}\n\n${Arr.join(parts, "\n\n")}\n`;
};

const grouped = (sections: readonly NavSection[], item: Numbered): readonly NavSection[] =>
  pipe(
    Arr.last(sections),
    Option.filter((last) => Equal.equals(last.title, item.slide.group)),
    Option.match({
      onNone: () => [...sections, { title: item.slide.group, items: [item] }],
      onSome: (last) => [
        ...Arr.dropRight(sections, NEXT),
        { ...last, items: [...last.items, item] },
      ],
    }),
  );

const navItem = ({ slide, number }: Numbered): string =>
  `<li><a href="#${number}"><span>${number}</span><span>${escape(slide.title)}</span></a></li>`;

const navSection = (section: NavSection): string => {
  const heading = Option.match(section.title, {
    onNone: () => "",
    onSome: (title) => `<h2>${escape(title)}</h2>`,
  });
  return `${heading}<ol>${pipe(section.items, Arr.map(navItem), Arr.join(""))}</ol>`;
};

const navOf = (deck: Deck): string => {
  const numbered = pipe(
    deck.slides,
    Arr.map((slide, index) => ({ slide, number: index + NEXT })),
  );
  const [sections] = Arr.mapAccum(numbered, [] as readonly NavSection[], (state, item) => [
    grouped(state, item),
    item,
  ]);
  return pipe(sections, Arr.map(navSection), Arr.join(""));
};

const overviewCard = (slide: Slide, index: number): string => {
  const number = index + NEXT;
  const group = Option.match(slide.group, {
    onNone: () => `Slide ${number}`,
    onSome: (name) => `Slide ${number} · ${escape(name)}`,
  });
  return `<button class="overview-card" type="button"><small>${group}</small><strong>${escape(slide.title)}</strong></button>`;
};

const overviewOf = (deck: Deck): string => pipe(deck.slides, Arr.map(overviewCard), Arr.join(""));

const sectionOf = (slide: Slide, index: number): string => {
  const number = index + NEXT;
  const className = pipe(["slide", slide.className], Arr.filter(Str.isNonEmpty), Arr.join(" "));
  const title = escape(slide.title);
  return `<section class="${className}" id="slide-${number}" data-title="${title}" aria-label="${number}. ${title}">${slide.body}</section>`;
};

const slidesOf = (deck: Deck): string => pipe(deck.slides, Arr.map(sectionOf), Arr.join("\n"));

const notesOf = (deck: Deck): string =>
  pipe(
    deck.slides,
    Arr.map((slide) => `<div class="note">${slide.notes}</div>`),
    Arr.join("\n"),
  );

export const renderDeck = (deck: Deck): string => `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escape(deck.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<style>${DECK_STYLE}</style>
<style>${deck.css}</style>
</head>
<body data-deck="${escape(deck.title)}">
<header class="topbar">
<button class="icon-button sidebar-toggle" type="button" aria-pressed="false" aria-label="目次 (S)">${ICON.menu}<span class="btn-label">目次</span></button>
<div class="deck-title">${escape(deck.title)}</div>
<button class="icon-button nav-prev" type="button" aria-label="前のスライド">${ICON.prev}</button>
<span class="counter"></span>
<button class="icon-button nav-next" type="button" aria-label="次のスライド">${ICON.next}</button>
<span class="timer">00:00</span>
<button class="icon-button timer-toggle" type="button" aria-pressed="false" aria-label="タイマー">${ICON.timer}</button>
<button class="icon-button notes-toggle" type="button" aria-pressed="false" aria-label="ノート (N)">${ICON.notes}<span class="btn-label">ノート</span></button>
<button class="icon-button overview-toggle" type="button" aria-pressed="false" aria-label="一覧 (G)">${ICON.grid}<span class="btn-label">一覧</span></button>
<button class="icon-button present" type="button" aria-label="発表 (F)">${ICON.play}<span class="btn-label">発表</span></button>
</header>
<div class="shell">
<nav class="sidebar" aria-label="スライド">${navOf(deck)}</nav>
<main class="main"><div class="column">
<div class="stage">
${slidesOf(deck)}
</div>
<div class="pager">
<button class="prev" type="button"><small>前へ</small><strong></strong></button>
<button class="next" type="button"><small>次へ</small><strong></strong></button>
</div>
<section class="notes" aria-label="スピーカーノート"><h2>スピーカーノート</h2>
${notesOf(deck)}
</section>
</div></main>
</div>
<div class="overview" role="dialog" aria-label="スライド一覧"><div class="overview-grid">${overviewOf(deck)}</div></div>
<script>${DECK_SCRIPT}</script>
</body>
</html>
`;

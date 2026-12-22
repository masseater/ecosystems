import { escapeAttribute } from "@r_masseater/quinvaro";
import { Array as Arr, pipe } from "effect";

import { PAGE_SCRIPT, PAGE_STYLE } from "./page.ts";
import type { Card, Deck } from "./vocabulary.ts";

const articleOf = ({ id, title, detail = "" }: Card): string =>
  `<article data-id="${escapeAttribute(id)}" hidden><h2>${escapeAttribute(title)}</h2><p>${escapeAttribute(detail)}</p><textarea aria-label="note" placeholder="note"></textarea></article>`;

export const renderSwipe = (deck: Deck): string => {
  const yes = escapeAttribute(deck.yes ?? "Pick");
  const no = escapeAttribute(deck.no ?? "Pass");
  const cards = pipe(deck.cards, Arr.map(articleOf), Arr.join(""));
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeAttribute(deck.title)}</title>
<style>${PAGE_STYLE}</style>
<header><h1>${escapeAttribute(deck.title)}</h1><output></output></header>
<main>${cards}<section hidden><ul></ul><button type="button" data-act="copy">Copy results</button></section></main>
<footer><button type="button" data-act="undo">Undo</button><button type="button" data-act="no" data-label="${no}">${no}</button><button type="button" data-act="yes" data-label="${yes}">${yes}</button></footer>
<script>${PAGE_SCRIPT}</script>
`;
};

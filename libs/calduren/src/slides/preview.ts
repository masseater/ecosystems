import { Array as Arr, Effect, FileSystem, Option, Path, String as Str, pipe } from "effect";
import { Base64 } from "effect/encoding";
import type { Page } from "playwright";

import { browserCall, printedDeck } from "./browser.ts";
import { readDeck } from "./deck.ts";
import type { Deck } from "./deck.ts";
import { renderDeck } from "./render.ts";

/** @hime5 calduren.slides.preview.columns */
const COLUMNS = 3;
/** @hime5 calduren.slides.preview.tile */
const TILE = 480;
/** @hime5 calduren.slides.preview.gap */
const GAP = 24;
/** @hime5 calduren.slides.preview.sheet-height */
const SHEET_HEIGHT = 400;
/** @hime5 calduren.slides.preview.next */
const NEXT = 1;
/** @hime5 calduren.slides.preview.sequential */
const sequential = { concurrency: 1 } as const;

const shotsOf = Effect.fn(function* shotsOf(page: Page) {
  const slides = yield* browserCall(() => page.locator(".slide").all());
  return yield* Effect.forEach(
    slides,
    (slide) =>
      browserCall(() => slide.screenshot()).pipe(Effect.map((bytes) => Base64.encode(bytes))),
    sequential,
  );
});

const sheetOf = (deck: Deck, shots: readonly string[]): string => {
  const tiles = pipe(
    deck.slides,
    Arr.map((slide, index) => {
      const shot = Option.getOrElse(Arr.get(shots, index), () => "");
      const title = Str.replaceAll("<", "&lt;")(slide.title);
      return `<figure><img src="data:image/png;base64,${shot}"><figcaption>${index + NEXT}. ${title}</figcaption></figure>`;
    }),
    Arr.join(""),
  );
  return `<style>body{margin:0;padding:${GAP}px;background:#e9ebe8;font:16px system-ui,sans-serif;color:#1d2424}main{display:grid;grid-template-columns:repeat(${COLUMNS},${TILE}px);gap:${GAP}px}figure{margin:0}img{display:block;width:${TILE}px;border:1px solid #cfd4cf}figcaption{margin-top:8px}</style><main>${tiles}</main>`;
};

const pictured = Effect.fn(function* pictured(deck: Deck, htmlPath: string, out: string) {
  const page = yield* printedDeck(htmlPath);
  const shots = yield* shotsOf(page);
  yield* browserCall(() => page.emulateMedia({ media: "screen" }));
  const width = COLUMNS * (TILE + GAP) + GAP;
  yield* browserCall(() => page.setViewportSize({ width, height: SHEET_HEIGHT }));
  yield* browserCall(() => page.setContent(sheetOf(deck, shots)));
  yield* browserCall(() => page.screenshot({ path: out, fullPage: true }));
}, Effect.scoped);

/** @internal */
export const writePreview = Effect.fn(function* writePreview(outlineFile: string, png: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const deck = yield* readDeck(outlineFile);
  const work = yield* fs.makeTempDirectoryScoped({ prefix: "calduren-" });
  const htmlPath = path.join(work, "index.html");
  yield* fs.writeFileString(htmlPath, renderDeck(deck));
  yield* pictured(deck, htmlPath, png);
}, Effect.scoped);

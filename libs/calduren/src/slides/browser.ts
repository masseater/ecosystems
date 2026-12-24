import { createRequire } from "node:module";

import { reasonOf } from "@r_masseater/quinvaro";
import { Effect, Path, Predicate, Schema } from "effect";
import type { BrowserType } from "playwright";

/** @hime5 calduren.slides.browser.playwright */
interface Playwright {
  readonly chromium: BrowserType;
}

const taggedError = Schema.TaggedError;

export class BrowserFailed extends taggedError<BrowserFailed, { readonly brand: unique symbol }>()(
  "BrowserFailed",
  { reason: Schema.String },
) {}

const isPlaywright = (value: unknown): value is Playwright =>
  Predicate.hasProperty(value, "chromium") && Predicate.hasProperty(value.chromium, "launch");

const failed = (cause: unknown): BrowserFailed => BrowserFailed.make({ reason: reasonOf(cause) });

export const browserCall = <Value>(
  run: () => Promise<Value>,
): Effect.Effect<Value, BrowserFailed> => Effect.tryPromise({ try: run, catch: failed });

const playwright = Effect.fn(function* playwright() {
  const loaded = yield* Effect.try({
    try: (): unknown => createRequire(import.meta.url)("playwright"),
    catch: failed,
  });
  if (!isPlaywright(loaded)) {
    return yield* BrowserFailed.make({ reason: "playwright does not export chromium" });
  }
  return loaded;
});

/** @hime5 calduren.slides.browser.slide */
export const SLIDE = { width: 1920, height: 1080 } as const;

/** @internal */
export const printedDeck = Effect.fn(function* printedDeck(htmlPath: string) {
  const path = yield* Path.Path;
  const url = yield* path.toFileUrl(htmlPath);
  const { chromium } = yield* playwright();
  const browser = yield* Effect.acquireRelease(
    browserCall(() => chromium.launch()),
    (opened) => browserCall(() => opened.close()).pipe(Effect.ignore()),
  );
  const page = yield* browserCall(() => browser.newPage({ viewport: SLIDE }));
  yield* browserCall(() => page.goto(url.href, { waitUntil: "networkidle" }));
  yield* browserCall(() => page.emulateMedia({ media: "print" }));
  return page;
});

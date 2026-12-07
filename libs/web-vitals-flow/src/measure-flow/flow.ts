import { Launcher } from "chrome-launcher";
import { Array, Effect, Option, Predicate, Result, Schema, pipe } from "effect";
import { startFlow } from "lighthouse";
import { launch } from "puppeteer-core";
import type { Browser, ElementHandle, Page, Point } from "puppeteer-core";

/**
 * Schema constructor for error classes that carry a tag, aliased so the class declaration reads as
 * a call.
 */
const taggedError = Schema.TaggedError;

class BrowserError extends taggedError<BrowserError, { readonly brand: unique symbol }>()(
  "BrowserError",
  { message: Schema.String, cause: Schema.Unknown },
) {}

/**
 * Wraps whatever Chrome, Puppeteer or Lighthouse threw into a browser error with a readable
 * message.
 */
const browserError = (cause: unknown): BrowserError =>
  BrowserError.make({
    message: pipe(
      Option.liftPredicate(cause, Predicate.isError),
      Option.map((error) => error.message),
      Option.orElse(() => Option.liftPredicate(cause, Predicate.isString)),
      Option.getOrElse(() => "the browser failed"),
    ),
    cause,
  });

/** Runs a promise-returning browser call, turning its rejection into a browser error. */
const attempt = <Value>(evaluate: () => Promise<Value>): Effect.Effect<Value, BrowserError> =>
  Effect.tryPromise({ try: evaluate, catch: browserError });

/**
 * Launches the first installed Chrome with the given flags, failing with a hint when none is found.
 */
const openBrowser = (chromeFlags: readonly string[]): Effect.Effect<Browser, BrowserError> =>
  Effect.gen(function* open() {
    const installation = yield* Effect.try({
      try: () => Launcher.getFirstInstallation(),
      catch: browserError,
    });
    const executablePath = yield* Option.fromNullishOr(installation).pipe(
      Effect.fromOption,
      Effect.mapError(() =>
        browserError("Chrome was not found. Set CHROME_PATH to its executable."),
      ),
    );
    return yield* attempt(() => launch({ executablePath, args: [...chromeFlags] }));
  });

/** Drops the fragment from a URL so in-page anchors count as the same page. */
const withoutHash = (url: string): string => {
  const parsed = new URL(url);
  parsed.hash = "";
  return parsed.href;
};

/** Reads the targets of every same-origin link on the page. */
const hrefsOn = (page: Page): Effect.Effect<readonly string[], BrowserError> =>
  attempt(() =>
    page.$$eval("a[href]", (anchors) => {
      const hrefs: string[] = [];
      for (const anchor of anchors) {
        if (anchor.origin === location.origin) {
          hrefs.push(anchor.href);
        }
      }
      return hrefs;
    }),
  );

/**
 * Same-origin pages a visitor can navigate to from the current page, deduplicated and excluding
 * itself.
 */
const linksOn = (page: Page): Effect.Effect<readonly string[], BrowserError> =>
  Effect.map(hrefsOn(page), (hrefs) =>
    pipe(
      hrefs,
      Array.map((href) => withoutHash(href)),
      Array.dedupe,
      Array.filter((href) => href !== withoutHash(page.url())),
    ),
  );

/** Browser page and running Lighthouse flow that every measurement step shares. */
interface Session {
  readonly page: Page;
  readonly flow: Awaited<ReturnType<typeof startFlow>>;
}

/**
 * Tells whether a link is the element a click at a point would actually hit, rather than something
 * covering it.
 */
const isTopmostAt = (
  anchor: ElementHandle<HTMLAnchorElement>,
  { x, y }: Readonly<Point>,
): Effect.Effect<boolean, BrowserError> =>
  attempt(() =>
    anchor.evaluate(
      (element, pointX, pointY) => {
        const hit = document.elementFromPoint(pointX, pointY);
        return hit !== null && element.contains(hit);
      },
      x,
      y,
    ),
  );

/** Finds the point where a real click lands on a link, if the link is visible and not covered. */
const pointToClick = (
  anchor: ElementHandle<HTMLAnchorElement>,
): Effect.Effect<Option.Option<Point>, BrowserError> =>
  Effect.gen(function* point() {
    yield* attempt(() => anchor.scrollIntoView());
    const center = yield* Effect.option(attempt(() => anchor.clickablePoint()));
    if (Option.isNone(center)) {
      return center;
    }
    const topmost = yield* isTopmostAt(anchor, center.value);
    if (!topmost) {
      return Option.none<Point>();
    }
    return center;
  });

/** Finds a point on the page where clicking reaches a link to the given target. */
const clickablePointTo = (
  page: Page,
  target: string,
): Effect.Effect<Option.Option<Point>, BrowserError> =>
  Effect.gen(function* find() {
    const anchors = yield* attempt(() => page.$$("a[href]"));
    return yield* Effect.findFirstFilter(anchors, (anchor) =>
      Effect.gen(function* candidate() {
        const href = yield* attempt(() => anchor.evaluate((element) => element.href));
        if (withoutHash(href) !== target) {
          return Result.fail(anchor);
        }
        const point = yield* pointToClick(anchor);
        return Result.fromOption(point, () => anchor);
      }),
    );
  });

/** Clicks a point and waits until the browser has fully loaded the target page. */
const clickAt = (
  page: Page,
  target: string,
  { x, y }: Readonly<Point>,
): Effect.Effect<void, BrowserError> =>
  attempt(() =>
    Promise.all([
      page.waitForFunction(
        (href) => {
          const here = new URL(location.href);
          here.hash = "";
          return here.href === href && document.readyState === "complete";
        },
        {},
        target,
      ),
      page.mouse.click(x, y),
    ]),
  );

/**
 * Records the timespan of clicking from one page to a linked page, returning its name when no
 * clickable link exists.
 */
const measureTransition = (
  { page, flow }: Session,
  url: string,
  link: string,
): Effect.Effect<Option.Option<string>, BrowserError> =>
  Effect.gen(function* transition() {
    const name = `${url} -> ${link}`;
    yield* attempt(() => page.goto(url, { waitUntil: "load" }));
    const point = yield* clickablePointTo(page, link);
    yield* Effect.annotateCurrentSpan("web_vitals.link.clickable", Option.isSome(point));
    if (Option.isNone(point)) {
      return Option.some(name);
    }
    yield* attempt(() => flow.startTimespan({ name }));
    yield* clickAt(page, link, point.value);
    yield* attempt(() => flow.endTimespan());
    return Option.none<string>();
  }).pipe(Effect.withSpan("web-vitals.transition", { attributes: { from: url, to: link } }));

/**
 * Measures a page load and then each same-origin transition from it, returning the transitions it
 * could not click.
 */
const measurePage = (
  session: Session,
  url: string,
): Effect.Effect<readonly string[], BrowserError> =>
  Effect.gen(function* visit() {
    yield* attempt(() => session.flow.navigate(url, { name: `load ${url}` })).pipe(
      Effect.withSpan("web-vitals.load", { attributes: { url } }),
    );
    const links = yield* linksOn(session.page);
    const skipped = yield* Effect.forEach(links, (link) => measureTransition(session, url, link), {
      concurrency: 1,
    });
    return Array.getSomes(skipped);
  });

/**
 * Runs a Lighthouse user flow over the pages and their links, returning the flow result, its HTML
 * report and the skipped transitions.
 */
export const measureFlow = Effect.fn("web-vitals.flow")(function* measureFlow(
  urls: readonly string[],
  chromeFlags: readonly string[],
) {
  const browser = yield* Effect.acquireRelease(openBrowser(chromeFlags), (opened) =>
    Effect.promise(() => opened.close()),
  );
  const page = yield* attempt(() => browser.newPage());
  const flow = yield* attempt(() => startFlow(page, { name: "web-vitals" }));
  const skipped = yield* Effect.forEach(urls, (url) => measurePage({ page, flow }, url), {
    concurrency: 1,
  });
  const result = yield* attempt(() => flow.createFlowResult()).pipe(
    Effect.withSpan("web-vitals.audit"),
  );
  const html = yield* attempt(() => flow.generateReport());
  return { result, html, unclickable: Array.flatten(skipped) };
}, Effect.scoped);

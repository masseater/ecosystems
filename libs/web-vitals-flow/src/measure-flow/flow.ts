import { Launcher } from "chrome-launcher";
import { Array, Effect, Option, Predicate, Result, Schema, pipe } from "effect";
import { startFlow } from "lighthouse";
import { TimeoutError, launch } from "puppeteer-core";
import type { Browser, ElementHandle, Page, Point } from "puppeteer-core";

const taggedError = Schema.TaggedError;

class BrowserError extends taggedError<BrowserError, { readonly brand: unique symbol }>()(
  "BrowserError",
  { message: Schema.String, cause: Schema.Unknown },
) {}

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

const attempt = <Value>(evaluate: () => Promise<Value>): Effect.Effect<Value, BrowserError> =>
  Effect.tryPromise({ try: evaluate, catch: browserError });

const openBrowser = Effect.fn(function* openBrowser(
  chromeFlags: readonly string[],
): Effect.fn.Return<Browser, BrowserError> {
  const installation = yield* Effect.try({
    try: () => Launcher.getFirstInstallation(),
    catch: browserError,
  });
  const executablePath = yield* Option.fromNullishOr(installation).pipe(
    Effect.fromOption,
    Effect.mapError(() => browserError("Chrome was not found. Set CHROME_PATH to its executable.")),
  );
  return yield* attempt(() => launch({ executablePath, args: [...chromeFlags] }));
});

const withoutHash = (url: string): string => {
  const parsed = new URL(url);
  parsed.hash = "";
  return parsed.href;
};

const followedHrefOf = (element: Element, origin: string): string => {
  if (!(element instanceof HTMLAnchorElement)) {
    return "";
  }
  const staysHere = element.target === "" || element.target === "_self";
  if (element.origin !== origin || !staysHere || element.hasAttribute("download")) {
    return "";
  }
  return element.href;
};

const hrefsOn = Effect.fn(function* hrefsOn(
  page: Page,
): Effect.fn.Return<readonly string[], BrowserError> {
  const { origin } = new URL(page.url());
  const anchors = yield* attempt(() => page.$$("a[href]"));
  const hrefs = yield* Effect.forEach(
    anchors,
    (anchor) => attempt(() => anchor.evaluate(followedHrefOf, origin)),
    { concurrency: "unbounded" },
  );
  return pipe(
    hrefs,
    Array.filter((href) => href !== ""),
  );
});

const linksOn = (page: Page): Effect.Effect<readonly string[], BrowserError> =>
  Effect.map(hrefsOn(page), (hrefs) =>
    pipe(
      hrefs,
      Array.map((href) => withoutHash(href)),
      Array.dedupe,
      Array.filter((href) => href !== withoutHash(page.url())),
    ),
  );

/** @hime5 web-vitals-flow.flow.session */
interface Session {
  readonly page: Page;
  readonly flow: Awaited<ReturnType<typeof startFlow>>;
}

/** @hime5 web-vitals-flow.flow.unclickable */
const UNCLICKABLE = "Not measured: no clickable link";

/** @hime5 web-vitals-flow.flow.unmoved */
const UNMOVED = "Clicked, but the address did not change";

/** @hime5 web-vitals-flow.flow.gap */
export interface Gap {
  readonly transition: string;
  readonly reason: string;
}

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

const pointToClick = Effect.fn(function* pointToClick(
  anchor: ElementHandle<HTMLAnchorElement>,
): Effect.fn.Return<Option.Option<Point>, BrowserError> {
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

const clickablePointTo = Effect.fn(function* clickablePointTo(
  page: Page,
  target: string,
): Effect.fn.Return<Option.Option<Point>, BrowserError> {
  const { origin } = new URL(page.url());
  const anchors = yield* attempt(() => page.$$("a[href]"));
  return yield* Effect.findFirstFilter(anchors, (anchor) =>
    Effect.gen(function* candidate() {
      const href = yield* attempt(() => anchor.evaluate(followedHrefOf, origin));
      if (href === "" || withoutHash(href) !== target) {
        return Result.fail(anchor);
      }
      const point = yield* pointToClick(anchor);
      return Result.fromOption(point, () => anchor);
    }),
  );
});

const clickAt = (page: Page, { x, y }: Readonly<Point>): Effect.Effect<boolean, BrowserError> => {
  const start = withoutHash(page.url());
  return attempt(() =>
    Promise.all([
      page.waitForFunction(
        (before) => {
          const here = new URL(location.href);
          here.hash = "";
          return here.href !== before && document.readyState === "complete";
        },
        {},
        start,
      ),
      page.mouse.click(x, y),
    ]),
  ).pipe(
    Effect.as(true),
    Effect.catchIf(
      ({ cause }) => cause instanceof TimeoutError,
      () => Effect.succeed(false),
    ),
  );
};

/** @hime5 web-vitals-flow.flow.transition */
interface Transition {
  readonly from: string;
  readonly to: string;
}

const measureTransition = Effect.fnUntraced(
  function* measureTransition(
    { page, flow }: Session,
    { from, to }: Transition,
  ): Effect.fn.Return<Option.Option<Gap>, BrowserError> {
    const name = `${from} -> ${to}`;
    yield* attempt(() => page.goto(from, { waitUntil: "load" }));
    const point = yield* clickablePointTo(page, to);
    yield* Effect.annotateCurrentSpan("web_vitals.link.clickable", Option.isSome(point));
    if (Option.isNone(point)) {
      return Option.some({ transition: name, reason: UNCLICKABLE });
    }
    yield* attempt(() => flow.startTimespan({ name }));
    const moved = yield* clickAt(page, point.value);
    yield* attempt(() => flow.endTimespan());
    return Option.liftPredicate({ transition: name, reason: UNMOVED }, () => !moved);
  },
  (measured, _session, { from, to }) =>
    measured.pipe(Effect.withSpan("web-vitals.transition", { attributes: { from, to } })),
);

const measurePage = Effect.fn(function* measurePage(
  session: Session,
  url: string,
): Effect.fn.Return<readonly Gap[], BrowserError> {
  yield* attempt(() => session.flow.navigate(url, { name: `load ${url}` })).pipe(
    Effect.withSpan("web-vitals.load", { attributes: { url } }),
  );
  const links = yield* linksOn(session.page);
  const skipped = yield* Effect.forEach(
    links,
    (link) => measureTransition(session, { from: url, to: link }),
    {
      concurrency: 1,
    },
  );
  return Array.getSomes(skipped);
});

export const measureFlow = Effect.fn(function* measureFlow(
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
  return { result, html, gaps: Array.flatten(skipped) };
}, Effect.scoped);

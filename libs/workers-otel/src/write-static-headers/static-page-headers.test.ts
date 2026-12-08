import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { bundleHeaders } from "./static-page-headers.ts";

/**
 * Page markup with one inline style, enough to make the headers include a style hash.
 * @hime5 workers-otel.test.static-page-headers.style-html
 */
const STYLE_HTML = "<style>a{color:red}</style>";

/**
 * Header settings for the tests, with a custom permissions policy for the work page only.
 * @hime5 workers-otel.test.static-page-headers.options
 */
const OPTIONS = {
  assetsDir: "assets",
  scriptSources: {},
  permissions: { work: "camera=(self)" },
  headTags: [],
} as const;

/**
 * Root and nested pages whose header rules the tests compare.
 * @hime5 workers-otel.test.static-page-headers.pages
 */
const PAGES = ["index.html", "work/index.html"] as const;

/**
 * Permissions-Policy line expected for pages that set no permissions of their own.
 * @hime5 workers-otel.test.static-page-headers.default-policy
 */
const DEFAULT_POLICY =
  "  Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()";

/** Renders the _headers file for the sample pages and keeps the lines with a given prefix. */
const linesStartingWith = (prefix: string): Promise<readonly string[]> =>
  Effect.runPromise(
    pipe(
      PAGES,
      Arr.map((fileName) => ({ fileName, html: STYLE_HTML })),
      bundleHeaders(OPTIONS),
      Effect.map((file) =>
        pipe(
          Str.split("\n")(file),
          Arr.filter((line) => Str.startsWith(prefix)(line)),
        ),
      ),
    ),
  );

test("the root page gets an exact rule and a nested page gets a prefix rule", () =>
  expect(linesStartingWith("/")).resolves.toStrictEqual(["/", "/work/*", "/assets/*"]));

test("a page with its own permissions gets them instead of the default policy", () =>
  expect(linesStartingWith("  Permissions-Policy:")).resolves.toStrictEqual([
    DEFAULT_POLICY,
    "  Permissions-Policy: camera=(self)",
    DEFAULT_POLICY,
  ]));

/** Renders the _headers file for pages under a base directory and keeps the path rule lines. */
const homeRules = (): Promise<readonly string[]> =>
  Effect.runPromise(
    pipe(
      ["site/index.html", "site/work/index.html"],
      Arr.map((fileName) => ({ fileName, html: STYLE_HTML })),
      bundleHeaders({ ...OPTIONS, assetsDir: "site/assets", home: "site" }),
      Effect.map((file) =>
        pipe(
          Str.split("\n")(file),
          Arr.filter((line) => Str.startsWith("/")(line)),
        ),
      ),
    ),
  );

test("a home page under a base directory gets an exact rule that its sub pages do not share", () =>
  expect(homeRules()).resolves.toStrictEqual(["/site/", "/site/work/*", "/site/assets/*"]));

/**
 * Count of inline styles that makes the policy line pass Cloudflare's header length limit.
 * @hime5 workers-otel.test.static-page-headers.many-styles
 */
const MANY_STYLES = 50;

/**
 * Page markup with so many inline styles that its header must be rejected as too long.
 * @hime5 workers-otel.test.static-page-headers.many-styles-html
 */
const manyStylesHtml = pipe(
  Arr.makeBy(MANY_STYLES, (index) => `<style>a${index}{color:red}</style>`),
  Arr.join(""),
);

test("a page whose policy line would pass Cloudflare's 2,000 character limit is rejected", () =>
  expect(
    Effect.runPromise(bundleHeaders(OPTIONS)([{ fileName: "index.html", html: manyStylesHtml }])),
  ).rejects.toThrow(RangeError));

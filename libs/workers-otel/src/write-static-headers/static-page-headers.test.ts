import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { bundleHeaders } from "./static-page-headers.ts";

/** @hime5 workers-otel.test.static-page-headers.style-html Page markup with one inline style, enough to make the headers include a style hash. */
const STYLE_HTML = "<style>a{color:red}</style>";

/** @hime5 workers-otel.test.static-page-headers.options Header settings for the tests, with a custom permissions policy for the work page only. */
const OPTIONS = {
  assetsDir: "assets",
  scriptSources: {},
  permissions: { work: "camera=(self)" },
  headTags: [],
} as const;

/** @hime5 workers-otel.test.static-page-headers.pages Root and nested pages whose header rules the tests compare. */
const PAGES = ["index.html", "work/index.html"] as const;

/** @hime5 workers-otel.test.static-page-headers.default-policy Permissions-Policy line expected for pages that set no permissions of their own. */
const DEFAULT_POLICY =
  "  Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()";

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

/** @hime5 workers-otel.test.static-page-headers.many-styles Count of inline styles that makes the policy line pass Cloudflare's header length limit. */
const MANY_STYLES = 50;

/** @hime5 workers-otel.test.static-page-headers.many-styles-html Page markup with so many inline styles that its header must be rejected as too long. */
const manyStylesHtml = pipe(
  Arr.makeBy(MANY_STYLES, (index) => `<style>a${index}{color:red}</style>`),
  Arr.join(""),
);

test("a page whose policy line would pass Cloudflare's 2,000 character limit is rejected", () =>
  expect(
    Effect.runPromise(bundleHeaders(OPTIONS)([{ fileName: "index.html", html: manyStylesHtml }])),
  ).rejects.toThrow(RangeError));

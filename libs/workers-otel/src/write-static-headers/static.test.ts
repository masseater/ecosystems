import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { ASSET_CACHE_CONTROL, SECURITY_HEADERS } from "#/policy/index.ts";

import {
  headerLines,
  headersFileFor,
  renderHeadersFile,
  inlineScriptHashes,
  inlineStyleHashes,
  pageSlug,
  sourceHash,
} from "./static.ts";
import type { PageHeaders } from "./static.ts";

/**
 * Header name that each page overrides with its own inline hashes.
 * @hime5 workers-otel.test.static.csp-header
 */
const CSP = "Content-Security-Policy";

/**
 * Number of the first generated page.
 * @hime5 workers-otel.test.static.first-page
 */
const FIRST_PAGE = 1;

/**
 * Largest page count whose rules, together with the document and cache rules, still fit in the
 * 100-rule limit of _headers.
 * @hime5 workers-otel.test.static.most-pages
 */
const MOST_PAGES = 98;

/**
 * Page count that pushes _headers past 100 rules, which must throw because Cloudflare drops the
 * rest.
 * @hime5 workers-otel.test.static.too-many-pages
 */
const TOO_MANY_PAGES = 99;

/** Generates numbered pages each with its own policy header. */
const pagesOf = (count: number): readonly PageHeaders[] =>
  pipe(
    Arr.range(FIRST_PAGE, count),
    Arr.map((index) => ({ path: `/page/${index}/`, headers: { [CSP]: `sha256-${index}` } })),
  );

/** Renders a _headers file that caches the asset folder. */
const headersFile = headersFileFor(["/assets/*"]);

describe("headerLines", () => {
  test("ヘッダを _headers の字下げした行にする", () => {
    expect(headerLines({ "X-Frame-Options": "DENY", "Cache-Control": "no-store" })).toStrictEqual([
      "  X-Frame-Options: DENY",
      "  Cache-Control: no-store",
    ]);
  });
});

describe("headersFileFor", () => {
  test("文書のルール、ページのルール、キャッシュのルールの順に並べ、末尾を改行で終える", () => {
    expect(
      Str.split(headersFile({ documentHeaders: { [CSP]: "default-src 'self'" }, pages: [] }), "\n"),
    ).toStrictEqual([
      "/*",
      ...headerLines(SECURITY_HEADERS),
      `  ${CSP}: default-src 'self'`,
      "/assets/*",
      `  Cache-Control: ${ASSET_CACHE_CONTROL}`,
      "",
    ]);
  });

  test("ページのパスの下で、ヘッダを外してから付け直す", () => {
    expect(headersFile({ documentHeaders: {}, pages: pagesOf(FIRST_PAGE) })).toContain(
      `/page/1/\n  ! ${CSP}\n  ${CSP}: sha256-1\n`,
    );
  });

  test("100 個のルールは書き出す", () => {
    expect(headersFile({ documentHeaders: {}, pages: pagesOf(MOST_PAGES) })).toContain(
      "/page/98/\n",
    );
  });

  test("101 個のルールは Cloudflare が残りを捨てるので投げる", () => {
    expect(() => headersFile({ documentHeaders: {}, pages: pagesOf(TOO_MANY_PAGES) })).toThrow(
      new RangeError("_headers は 100 個までのルールしか持てない: 101"),
    );
  });
});

describe("sourceHash", () => {
  test("本文の SHA-256 を CSP のハッシュの書式で返す", () =>
    expect(Effect.runPromise(sourceHash(""))).resolves.toBe(
      "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='",
    ));
});

describe("pageSlug", () => {
  test("index.html と拡張子を落とす", () => {
    expect([pageSlug("index.html"), pageSlug("a/index.html"), pageSlug("a/b.html")]).toStrictEqual([
      "",
      "a/",
      "a/b",
    ]);
  });
});

describe("inlineScriptHashes", () => {
  test("src の無い script の本文だけを、重複を除いてハッシュにする", () =>
    expect(
      Effect.runPromise(
        inlineScriptHashes('<script></script><script src="/a.js"></script><script></script>'),
      ),
    ).resolves.toStrictEqual(["'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='"]));

  test("JSON などのデータブロックは実行されないので、ハッシュにしない", () =>
    expect(
      Effect.runPromise(
        inlineScriptHashes(
          '<script type="application/json" id="state">{}</script><script type="module"></script>',
        ),
      ),
    ).resolves.toStrictEqual(["'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='"]));
});

describe("inlineStyleHashes", () => {
  test("style の本文を、重複を除いてハッシュにする", () =>
    expect(
      Effect.runPromise(inlineStyleHashes("<style></style><p></p><style></style>")),
    ).resolves.toStrictEqual(["'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='"]));
});

describe("renderHeadersFile", () => {
  const LIMIT = 2000;

  const OVER = 1;

  const PREFIX = "  X-Test: ";

  const ruleOf = (lineLength: number): readonly string[] => [
    "/*",
    `${PREFIX}${Str.repeat(lineLength - PREFIX.length)("a")}`,
  ];

  test("2,000 文字ちょうどの行は書き出す", () => {
    expect(() => renderHeadersFile([ruleOf(LIMIT)])).not.toThrow();
  });

  test("2,000 文字を超える行は Cloudflare がヘッダーごと捨てるので投げる", () => {
    expect(() => renderHeadersFile([ruleOf(LIMIT + OVER)])).toThrow(RangeError);
  });
});

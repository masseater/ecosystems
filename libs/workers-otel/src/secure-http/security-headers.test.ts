import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { securityHeadersFor } from "./security-headers.ts";

/**
 * Content security policy a route sets itself, which the middleware must leave in place.
 * @hime5 workers-otel.test.security-headers.own-policy
 */
const OWN_POLICY = "default-src 'self'";

/**
 * Response carrying its own content security policy.
 * @hime5 workers-otel.test.security-headers.own
 */
const OWN = HttpServerResponse.setHeader(
  HttpServerResponse.text("own"),
  "content-security-policy",
  OWN_POLICY,
);

/**
 * Router with a plain route, a route with its own policy, a failing route and the default header
 * middleware.
 * @hime5 workers-otel.test.security-headers.routes
 */
const routes = Layer.mergeAll(
  HttpRouter.add("GET", "/plain", HttpServerResponse.text("plain")),
  HttpRouter.add("GET", "/own", OWN),
  HttpRouter.add("GET", "/broken", Effect.die("broken")),
  securityHeadersFor({}),
);

/**
 * Opens a web handler over the test routes without request logging.
 * @hime5 workers-otel.test.security-headers.open-handler
 */
const openHandler = Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true }));

/** Requests a path from a fresh handler and returns the response headers. */
const headersOf = (path: string): Effect.Effect<Headers> =>
  Effect.acquireUseRelease(
    openHandler,
    ({ handler }) =>
      Effect.promise(() => handler(new Request(`http://localhost${path}`))).pipe(
        Effect.map((response) => response.headers),
      ),
    ({ dispose }) => Effect.promise(dispose),
  );

it.effect("すべてのルートの応答にサーバーのセキュリティヘッダーを付ける", () =>
  Effect.gen(function* plain() {
    const headers = yield* headersOf("/plain");

    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
  }),
);

it.effect("HTML でない応答もほかのサイトから読み込ませない", () =>
  Effect.gen(function* resource() {
    const headers = yield* headersOf("/plain");

    expect(headers.get("cross-origin-resource-policy")).toBe("same-origin");
  }),
);

it.effect("ルートが自分で付けたヘッダーは上書きしない", () =>
  Effect.gen(function* own() {
    const headers = yield* headersOf("/own");

    expect(headers.get("content-security-policy")).toBe(OWN_POLICY);
    expect(headers.get("x-frame-options")).toBe("DENY");
  }),
);

/**
 * Router serving one HTML page behind the default header middleware.
 * @hime5 workers-otel.test.security-headers.page-routes
 */
const pageRoutes = Layer.mergeAll(
  HttpRouter.add("GET", "/page", HttpServerResponse.html("<html><body>page</body></html>")),
  securityHeadersFor({}),
);

/**
 * Response headers of the HTML page, used to check the full page policy.
 * @hime5 workers-otel.test.security-headers.page-headers
 */
const pageHeaders = Effect.acquireUseRelease(
  Effect.sync(() => HttpRouter.toWebHandler(pageRoutes, { disableLogger: true })),
  ({ handler }) =>
    Effect.promise(() => handler(new Request("http://localhost/page"))).pipe(
      Effect.map((response) => response.headers),
    ),
  ({ dispose }) => Effect.promise(dispose),
);

it.effect("HTML の応答にはページの方針を丸ごと付ける", () =>
  Effect.gen(function* page() {
    const headers = yield* pageHeaders;

    expect(headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(headers.get("cross-origin-embedder-policy")).toBe("credentialless");
    expect(headers.get("cross-origin-resource-policy")).toBe("same-origin");
  }),
);

/**
 * Router serving an HTML page whose middleware allows framing one external source.
 * @hime5 workers-otel.test.security-headers.embedding-routes
 */
const embeddingRoutes = Layer.mergeAll(
  HttpRouter.add("GET", "/page", HttpServerResponse.html("<html><body>page</body></html>")),
  securityHeadersFor({ frame: ["https://embed.example"] }),
);

/**
 * Response headers of the page that declares a frame source, used to check the declared source
 * reaches the policy.
 * @hime5 workers-otel.test.security-headers.embedding-headers
 */
const embeddingHeaders = Effect.acquireUseRelease(
  Effect.sync(() => HttpRouter.toWebHandler(embeddingRoutes, { disableLogger: true })),
  ({ handler }) =>
    Effect.promise(() => handler(new Request("http://localhost/page"))).pipe(
      Effect.map((response) => response.headers),
    ),
  ({ dispose }) => Effect.promise(dispose),
);

it.effect("アプリが宣言したソースを HTML の応答の方針に入れる", () =>
  Effect.gen(function* embedding() {
    const headers = yield* embeddingHeaders;

    expect(headers.get("content-security-policy")).toContain("frame-src https://embed.example");
    expect(headers.has("cross-origin-embedder-policy")).toBe(false);
  }),
);

it.effect("どのルートにも当たらない 404 にもヘッダーを付ける", () =>
  Effect.gen(function* missing() {
    const headers = yield* headersOf("/missing");

    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.has("content-security-policy")).toBe(true);
  }),
);

it.effect("ルートが失敗した 500 にもヘッダーを付ける", () =>
  Effect.gen(function* broken() {
    const headers = yield* headersOf("/broken");

    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.has("content-security-policy")).toBe(true);
  }),
);

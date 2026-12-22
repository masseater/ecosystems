---
name: secure-site-headers
description: Use when a site or API served from Cloudflare Workers or as static assets needs security response headers, with the security-headers entries of @r_masseater/workers-otel. Covers choosing the entry for an Effect HttpRouter app, a plain fetch handler, or a static site built with Vite, writing the Content-Security-Policy sources a page needs (embedded videos, images, scripts, fonts, connections, reporting), cross-origin isolation and why an iframe drops it, keeping headers a route sets itself, and rejecting cross-site or non-JSON writes. Also use when a browser blocks an embed, an image or a script with a CSP or COEP error on such a site.
---

# secure-site-headers

Pick the entry by how the response is made, give it the outside sources the pages load, and check the headers of a real response.

| The site serves through                   | Entry                                                 | Function             |
| ----------------------------------------- | ----------------------------------------------------- | -------------------- |
| An `effect/http` `HttpRouter`             | `@r_masseater/workers-otel/security-headers/http`     | `securityHeadersFor` |
| Any other fetch handler (Elysia, Hono, …) | `@r_masseater/workers-otel/security-headers/response` | `securedResponse`    |
| Static files built with Vite              | `@r_masseater/workers-otel/security-headers/vite`     | `staticPageHeaders`  |

The functions `securityHeaders`, `embeddedVideoSources`, `contentSecurityPolicy` and `serverPageHeaders` come from `@r_masseater/workers-otel/security-headers`.

## Setup

### An `HttpRouter` app

Merge `securityHeadersFor(sources)` into the layer of routes. It is a global middleware, so it covers every route, the 404 and a route that dies:

```ts
import { embeddedVideoSources } from "@r_masseater/workers-otel/security-headers";
import { securityHeadersFor } from "@r_masseater/workers-otel/security-headers/http";
import { Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

const routes = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    "/watch",
    HttpServerResponse.html('<iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe>'),
  ),
  HttpRouter.add("GET", "/api/videos", HttpServerResponse.jsonUnsafe([{ id: "abc" }])),
);

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(routes, securityHeadersFor(embeddedVideoSources())),
  { disableLogger: true },
);

export default { fetch: (request: Request): Promise<Response> => handler(request) };
```

An HTML response (by its content type) gets the page headers of `serverPageHeaders(sources)`: HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` and a Content-Security-Policy built from `sources`. Any other response gets the same base headers, `Cross-Origin-Resource-Policy` and a CSP of `frame-ancestors 'none'; base-uri 'none'; object-src 'none'`. A header the route already set is kept.

### Any other fetch handler

```ts
import { securedResponse } from "@r_masseater/workers-otel/security-headers/response";

import { app } from "./app.ts";

export default {
  fetch: (request: Request): Promise<Response> => securedResponse(() => app.fetch(request)),
};
```

`securedResponse` adds the base headers and the short CSP above to whatever the handler returns, keeps headers it already has, and copies a response whose headers are immutable (one returned by `fetch()`) instead of failing. It adds no page CSP; build one with `serverPageHeaders` when the handler serves pages.

## Core Patterns

### Write the sources of a page

`PageSources` lists what a page loads from elsewhere. `'self'` is always allowed, and Cloudflare Web Analytics is always allowed in `script-src` and `connect-src`.

| Field              | Goes into                                                                           |
| ------------------ | ----------------------------------------------------------------------------------- |
| `script`           | `script-src`, after `'self'`; hashes such as `'sha256-…'` go here too               |
| `style`            | `style-src`; `style-src-attr 'unsafe-inline'` is always added for page responses    |
| `image`            | `img-src`, after `'self' data: blob:`                                               |
| `connect`          | `connect-src`                                                                       |
| `font`             | `font-src 'self'` plus these; without it there is no `font-src`                     |
| `worker`           | `worker-src 'self'` plus these                                                      |
| `frame`            | `frame-src`; also removes `Cross-Origin-Embedder-Policy` (see below)                |
| `report`           | a URL: `Reporting-Endpoints`, `Report-To`, `NEL` and `report-to default` in the CSP |
| `speculationRules` | a URL: the `Speculation-Rules` header                                               |

`embeddedVideoSources()` returns the YouTube (no-cookie) and Niconico player frames and thumbnails; spread it to add your own:

```ts
import { embeddedVideoSources } from "@r_masseater/workers-otel/security-headers";
import { securityHeadersFor } from "@r_masseater/workers-otel/security-headers/http";

export const headers = securityHeadersFor({
  ...embeddedVideoSources(),
  image: [...embeddedVideoSources().image, "https://images.example.com"],
  connect: ["https://api.example.com"],
  report: "https://example.com/reports",
});
```

### Cross-origin isolation and iframes

Without `frame`, a page gets `Cross-Origin-Embedder-Policy: credentialless`, which with COOP makes it cross-origin isolated. A cross-origin iframe loads under COEP only if it opts in itself, so as soon as `frame` is given the page drops COEP and keeps only COOP and CORP. A page that needs isolation (for example for `SharedArrayBuffer`) cannot also embed such frames.

### Reject writes from other sites

`@r_masseater/workers-otel/security-headers/request` has two checks for requests whose method is not `GET`, `HEAD` or `OPTIONS`:

```ts
import {
  writesFromAnotherSite,
  writesWithoutJson,
} from "@r_masseater/workers-otel/security-headers/request";

export const guardWrites = (request: Request): Response | undefined => {
  if (writesFromAnotherSite(request)) {
    return new Response("Forbidden", { status: 403 });
  }
  if (writesWithoutJson(request)) {
    return new Response("Unsupported Media Type", { status: 415 });
  }
  return undefined;
};
```

`writesFromAnotherSite` is true only when an `Origin` header is present and differs from the request URL's origin; a write without `Origin` passes it, so pair it with `writesWithoutJson`, which a plain HTML form cannot satisfy.

## Common Mistakes

### HIGH: leaving out the sources of embedded content

```ts
Layer.mergeAll(routes, securityHeadersFor({}));
```

The page then has no `frame-src` and keeps COEP, so the browser blocks the YouTube player and its thumbnails while the rest of the page works. Pass every outside origin the page loads, for videos `embeddedVideoSources()`.

Source: [src/policy/headers.ts](../../src/policy/headers.ts), [src/secure-http/security-headers.test.ts](../../src/secure-http/security-headers.test.ts).

### MEDIUM: setting the headers by hand in each route

Headers set by each handler miss the router's 404 and every route that dies, and the result of `securityHeaders()` carries `Cross-Origin-Embedder-Policy: require-corp`, which blocks every cross-origin resource without CORP. Merge `securityHeadersFor` once into the layer given to `HttpRouter.toWebHandler`; it is global, so it also covers those responses, and a route that must differ sets only that header.

Source: [src/secure-http/security-headers.ts](../../src/secure-http/security-headers.ts), [src/secure-http/security-headers.test.ts](../../src/secure-http/security-headers.test.ts).

### MEDIUM: expecting a page CSP from `securedResponse`

`securedResponse` only adds the short CSP that forbids framing, `<base>` and plugins. HTML from such a handler has no `script-src` or `img-src` limits until the handler sets `serverPageHeaders(sources)` on its page responses itself.

Source: [src/secure-response/response.ts](../../src/secure-response/response.ts).

## Completion

Request one page, one API route and one missing path of the running site (Miniflare or `wrangler dev`) and read the response headers. The page has the CSP with every origin it loads, COEP only when it has no frames, and every response has `X-Content-Type-Options: nosniff`. Then open the page in a browser with the console open: a CSP or COEP error names the directive and the origin to add to `sources`.

## References

- When the site is static files built with Vite or another generator, read [static sites](references/static-sites.md) to write the `_headers` file.

## 出典

- [src/security-headers.ts](../../src/security-headers.ts)
- [src/policy/headers.ts](../../src/policy/headers.ts)
- [src/secure-http/security-headers.ts](../../src/secure-http/security-headers.ts)
- [src/secure-response/response.ts](../../src/secure-response/response.ts)
- [src/guard-writes/write-guard.ts](../../src/guard-writes/write-guard.ts)
- [src/config/web-analytics.ts](../../src/config/web-analytics.ts)
- [src/secure-http/security-headers.test.ts](../../src/secure-http/security-headers.test.ts)
- [src/secure-response/response.test.ts](../../src/secure-response/response.test.ts)
- [src/guard-writes/write-guard.test.ts](../../src/guard-writes/write-guard.test.ts)

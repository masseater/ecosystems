# Static sites

Static assets on Cloudflare get their headers from a `_headers` file in the build output. Cloudflare reads at most 100 rules and drops any line longer than 2,000 characters, so both writers below fail the build with a `RangeError` instead of shipping a file whose headers silently do not apply.

## Vite builds: `staticPageHeaders`

`staticPageHeaders(options)` from `@r_masseater/workers-otel/security-headers/vite` is a build-only Vite plugin. It adds `headTags` to every HTML page and writes `_headers`: one rule for every path, one for each directory with an `index.html`, and one for the assets directory with `Cache-Control: public, max-age=31536000, immutable`. Each rule carries a CSP with the SHA-256 hashes of the inline `<style>` and `<script>` elements of the pages it answers for.

```ts
import { staticPageHeaders } from "@r_masseater/workers-otel/security-headers/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    staticPageHeaders({
      assetsDir: "assets",
      scriptSources: { "": ["https://cdn.example.com"], camera: ["'wasm-unsafe-eval'"] },
      connectSources: ["https://api.example.com"],
      permissions: { camera: "camera=(self)" },
      headTags: [],
    }),
  ],
});
```

| Option           | Meaning                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `assetsDir`      | Output directory of hashed assets, relative to the output root (`site/assets` when the site lives under `site/`).         |
| `home`           | Directory of the home page in the output; empty by default. The home rule is `/<home>/`, and other pages are `/<page>/*`. |
| `scriptSources`  | Extra `script-src` sources by page; a key applies to that page and every page below it, and `""` to the root page only.   |
| `connectSources` | Extra `connect-src` sources for every page.                                                                               |
| `permissions`    | A `Permissions-Policy` that replaces the default for one page (its full output path, such as `site/work`).                |
| `headTags`       | Tags injected into every page, such as a Web Analytics beacon.                                                            |

A path that no page has, a `404.html` and a single-page app's deep routes get the rule for every path, which has the sources, the permissions and the hashes of the home page. A page that is a file of its own, such as `about.html` at `/about`, is covered by the rule of its directory, and gets its own rule when `scriptSources` or `permissions` names it (`about`).

Cloudflare applies every rule that matches a path and joins the values of a header that several rules set, so every rule after the first detaches the headers it would inherit.

Pages get COOP, CORP and `Cross-Origin-Embedder-Policy: credentialless`. Other files, such as an image for link previews, get the same headers without CORP, so other sites can still show them. Many inline `<style>` and `<script>` elements in the pages of one rule can push its CSP line over 2,000 characters; move them to files when the build reports it.

## Other generators: `headersFileFor`

`@r_masseater/workers-otel/security-headers/static` has the pieces for a generator that is not Vite:

```ts
import { contentSecurityPolicy } from "@r_masseater/workers-otel/security-headers";
import {
  headersFileFor,
  pageHashes,
  pageSlug,
} from "@r_masseater/workers-otel/security-headers/static";
import { Effect } from "effect";

export const headersFile = (
  pages: readonly string[],
  read: (page: string) => Effect.Effect<string>,
) =>
  pageHashes({ entries: pages, read }).pipe(
    Effect.map((hashed) =>
      headersFileFor(["/assets/*"])({
        documentHeaders: {
          "Content-Security-Policy": contentSecurityPolicy({ script: [], style: [] }),
        },
        pages: hashed.map(({ page, hashes }) => ({
          path: `/${pageSlug(page)}`,
          headers: {
            "Content-Security-Policy": contentSecurityPolicy({ script: hashes, style: [] }),
          },
        })),
      }),
    ),
  );
```

- `pageHashes({ entries, read })` reads every `.html` entry and returns the hashes of the inline scripts that a browser checks (no `src`, and a type of `module`, `importmap`, `speculationrules`, a JavaScript MIME type, an empty string, or none). `inlineScriptHashes(html)` and `inlineStyleHashes(html)` do the same for one page, including the contents of `<noscript>` and `<template>`; `sourceHash(text)` hashes one body.
- `headersFileFor(immutablePaths)({ documentHeaders, pages })` writes a `/*` rule with the headers of `securityHeaders()` (which include `Cross-Origin-Embedder-Policy: require-corp`) and `documentHeaders`, one rule per page that first detaches and then sets that page's headers, and an immutable cache rule per path. Two of the 100 rules are taken, so at most 98 pages get their own rule.
- `pageSlug("work/index.html")` is `work/`, and `pageSlug("about.html")` is `about`.
- For a single-page app, `assetHeaders({ page, base })` from `@r_masseater/workers-otel/security-headers` writes the whole file: `page` headers on `<base>/*` and the immutable cache on `<base>/assets/*`.

Source: [src/write-static-headers/static-page-headers.ts](../../../src/write-static-headers/static-page-headers.ts), [src/write-static-headers/static.ts](../../../src/write-static-headers/static.ts), [src/policy/headers.ts](../../../src/policy/headers.ts), [src/write-static-headers/static-page-headers.test.ts](../../../src/write-static-headers/static-page-headers.test.ts), [src/write-static-headers/static.test.ts](../../../src/write-static-headers/static.test.ts).

---
name: add-web-analytics
description: Use when a site built with Vite, or HTML rendered on a server or in a React head, should send page views to Cloudflare Web Analytics through its beacon script, loaded with Subresource Integrity, only in builds that have a site token, and allowed by the site's Content-Security-Policy, with beaconHeadTags, beaconHtml, beaconScripts and the origin constants of @r_masseater/react-ui/web-analytics. Not for tracing or other analytics services.
---

# add-web-analytics

The package pins one version of Cloudflare's beacon script with its integrity hash and builds the `<script>` tag from a site token. It gives the same tag in three shapes, and it gives the two origins that the site's Content-Security-Policy must allow.

## Setup

```sh
vp add @r_masseater/react-ui effect
```

Pass the Web Analytics site token as it comes, for example straight from the environment. Each function takes `unknown`: a non-empty string gives one tag, and anything else (`undefined`, `""`, an object) gives none, so builds without a token have no beacon and need no condition around the call.

## Core Patterns

### Choose the shape that fits where the HTML is made

| Function                | Returns                                     | Use in                                  |
| ----------------------- | ------------------------------------------- | --------------------------------------- |
| `beaconHeadTags(token)` | Vite tag descriptors injected into `<head>` | A Vite plugin's `transformIndexHtml`    |
| `beaconHtml(token)`     | One HTML string, attribute values escaped   | HTML built as a string on a server      |
| `beaconScripts(token)`  | Props for React's `<script>`                | A React component that renders the head |

A Vite site:

```ts
import { beaconHeadTags } from "@r_masseater/react-ui/web-analytics";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    {
      name: "web-analytics",
      transformIndexHtml: () => beaconHeadTags(process.env["CF_WEB_ANALYTICS_TOKEN"]),
    },
  ],
});
```

HTML made on a server:

```ts
import { beaconHtml } from "@r_masseater/react-ui/web-analytics";

export const withBeacon = (html: string, token: unknown): string =>
  html.replace("</head>", `${beaconHtml(token)}</head>`);
```

A React head:

```tsx
import { beaconScripts } from "@r_masseater/react-ui/web-analytics";
import type { ReactNode } from "react";

export const Beacon = ({ token }: Readonly<{ token: unknown }>): ReactNode =>
  beaconScripts(token).map((script) => <script key={script.src} {...script} />);
```

Each tag is `defer`, carries `integrity` and `crossorigin="anonymous"`, and sets `data-cf-beacon` to `{"token":"…"}`.

### Allow the beacon in the Content-Security-Policy

The script loads from `WEB_ANALYTICS_SCRIPT_ORIGIN` and sends its reports to `WEB_ANALYTICS_REPORT_ORIGIN`, a different origin. Add the first to `script-src` and the second to `connect-src`:

```ts
import {
  WEB_ANALYTICS_REPORT_ORIGIN,
  WEB_ANALYTICS_SCRIPT_ORIGIN,
} from "@r_masseater/react-ui/web-analytics";

export const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' ${WEB_ANALYTICS_SCRIPT_ORIGIN}`,
  `connect-src 'self' ${WEB_ANALYTICS_REPORT_ORIGIN}`,
].join("; ");
```

Use the constants rather than typing the hosts, so the policy changes with the package.

## Common Mistakes

### HIGH: Allowing only the script origin

```ts
`connect-src 'self' ${WEB_ANALYTICS_SCRIPT_ORIGIN}`;
```

The script loads, but the browser blocks every report, so Web Analytics shows no visits. `connect-src` needs `WEB_ANALYTICS_REPORT_ORIGIN`.

### HIGH: Turning a missing token into a string

`beaconHeadTags(String(process.env["CF_WEB_ANALYTICS_TOKEN"]))` or a template literal turns a missing token into `"undefined"`, which is a non-empty string, so every build without a token ships a beacon with a wrong token. Pass the value unchanged.

### MEDIUM: Pasting Cloudflare's snippet by hand

A hand-written tag drops the pinned version and the integrity hash, and its `data-cf-beacon` JSON is easy to quote wrongly in HTML. Use one of the three functions.

## Completion

- The built HTML of a build with the token has exactly one beacon `<script>` in `<head>` with `integrity`; a build without the token has none.
- In the browser, the page loads the beacon with no Content-Security-Policy violation in the console, and a request to the report origin follows the page load.

## 出典

- [the beacon and its origins](../../src/web-analytics.ts)
- [the tests of the token handling](../../src/web-analytics.test.ts)

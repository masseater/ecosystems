---
name: receive-browser-telemetry
description: Use when spans, logs or metrics that a site's pages record in the browser (page loads, clicks, fetches, Web Vitals, client errors) must be kept next to the Worker's own logs, by posting them over OTLP/HTTP JSON to the Cloudflare Worker that serves the site, with the browser-spans, browser-logs and browser-metrics entries of @r_masseater/workers-otel. Covers mounting the receiving routes, matching the browser's service.name, what the routes accept and reject, and where the telemetry shows up. Not for spans the Worker records itself.
---

# receive-browser-telemetry

Each entry returns a fetch handler for one OTLP signal. The handler accepts a same-origin OTLP/HTTP JSON export, keeps the items whose resource `service.name` equals the `service` you give it, and writes each one as an Info log line of the Worker. The lines then sit in Workers Logs with the Worker's own logs.

## 前提

- <skill:@r_masseater/workers-otel#trace-workers-requests>: the Worker's logs must be enabled and persisted, which `withWorkersTracing` of that skill does.
- [src/receive-browser/receive.ts](../../src/receive-browser/receive.ts)
- [src/workers-tracing-browser-spans.ts](../../src/workers-tracing-browser-spans.ts)
- [src/workers-tracing-browser-logs.ts](../../src/workers-tracing-browser-logs.ts)
- [src/workers-tracing-browser-metrics.ts](../../src/workers-tracing-browser-metrics.ts)
- [src/span/otlp-spans.ts](../../src/span/otlp-spans.ts)
- [src/workers-tracing-browser-spans.test.ts](../../src/workers-tracing-browser-spans.test.ts)

## Setup

Mount the handlers on the Worker that serves the pages, at the paths the browser exporters post to:

```ts
import { browserLogs } from "@r_masseater/workers-otel/workers-tracing/browser-logs";
import { browserMetrics } from "@r_masseater/workers-otel/workers-tracing/browser-metrics";
import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";

import { serveSite } from "./site.ts";

const BROWSER = { service: "notes-web" };

const receivers: Readonly<Record<string, (request: Request) => Promise<Response>>> = {
  "/otlp/v1/traces": browserSpans(BROWSER),
  "/otlp/v1/logs": browserLogs(BROWSER),
  "/otlp/v1/metrics": browserMetrics(BROWSER),
};

export default {
  fetch: (request: Request): Promise<Response> =>
    receivers[new URL(request.url).pathname]?.(request) ?? serveSite(request),
};
```

In the page, configure the OpenTelemetry web SDK with the resource attribute `service.name` set to the same `service` (`notes-web` here) and the OTLP/HTTP exporters (`@opentelemetry/exporter-trace-otlp-http`, `-logs-otlp-http`, `-metrics-otlp-http`, which send JSON) with the same-origin URLs `/otlp/v1/traces`, `/otlp/v1/logs` and `/otlp/v1/metrics`.

## Core Patterns

### What a request must look like

| Request                                                          | Answer                               |
| ---------------------------------------------------------------- | ------------------------------------ |
| `POST`, `Origin` of the same host, valid OTLP JSON of the signal | `202`, each item of `service` logged |
| Another method                                                   | `405`                                |
| No `Origin` header, or another host                              | `403`                                |
| Body over 64 KiB (declared or read)                              | `413`                                |
| More than 256 spans, log records or data points of `service`     | `413`                                |
| Not OTLP JSON for that signal (for example protobuf, or `{}`)    | `400`                                |

Items whose `service.name` differs are dropped and still answered with `202`, so a foreign or misconfigured exporter cannot fill the logs. A rejected request logs a Warning `otlp.browser_rejected` with its `reason`.

### Where the telemetry appears

Each accepted item is one Info line, `otlp.span`, `otlp.log` or `otlp.metric`. A span line carries `service`, `scope`, `traceId`, `spanId`, `parentSpanId`, `spanName`, `startTimeUnixNano`, `endTimeUnixNano` and the span's flattened `attributes`. Every line also carries what Cloudflare knows of the client: `user_agent.original`, `client.geo.country_iso_code`, `cloudflare.colo`, `cloudflare.as_organization` and `cloudflare.verified_bot_category` when present. Query Workers Logs for `otlp.span` and the `service` to see them.

## Common Mistakes

### HIGH: giving the Worker's name as `service`

```ts
browserSpans({ service: "notes" });
```

`service` must equal the `service.name` the browser SDK sends, not the Worker's name. When they differ every export is answered `202` and nothing is logged, so the page looks healthy and the logs stay empty.

Source: [src/span/otlp-spans.ts](../../src/span/otlp-spans.ts), [src/workers-tracing-browser-spans.test.ts](../../src/workers-tracing-browser-spans.test.ts).

### HIGH: posting from another origin or with protobuf

An exporter that posts to the Worker's `workers.dev` host from a page on the custom domain, or to a collector host, is cross-origin and gets `403`; a protobuf exporter (`-otlp-proto`) gets `400`. Post JSON to a path on the page's own origin.

Source: [src/receive-browser/receive.ts](../../src/receive-browser/receive.ts).

### MEDIUM: exporting too much in one request

A batch over 256 items or 64 KiB is rejected whole with `413`. Keep the browser batch processor's maximum export batch size well under 256 and avoid large attributes.

Source: [src/receive-browser/receive.ts](../../src/receive-browser/receive.ts).

## Completion

Load a page and watch the network panel: the exports to `/otlp/v1/*` answer `202`. Then find an `otlp.span` line with your `service` in Workers Logs (or, before deploying, in the logs a Miniflare test receives, as described in <skill:@r_masseater/workers-otel#assert-telemetry-in-tests>). A `202` with no line means the `service` does not match; `403`, `400` or `413` name the rule above that the request broke, and the Warning line gives the reason.

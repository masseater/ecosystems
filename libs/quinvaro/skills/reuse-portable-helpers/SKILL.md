---
name: reuse-portable-helpers
description: Use before writing a small helper in TypeScript that must run on Cloudflare Workers, in a browser or on Node.js - failing on a non-2xx HTTP response with its body, waiting until a server answers, reading a Bearer token or server-sent event data lines, hashing with SHA-256, gunzipping, escaping an HTML attribute, reading text or attributes of parse5 nodes, turning a failure or Cause into a message, averaging numbers, computing something once, writing a value as JSON, collecting the strings in JSON, reading the named groups of a regular expression match, writing a Markdown table, the start of the line at an offset, checking an ISO date, writing m:ss clocks, dot products and unit vectors, the host of a URL, overlapping spans, a seeded random sequence, or the path of tree nodes at an offset. Covers the subpaths of @r_masseater/quinvaro other than path and glob.
---

# reuse-portable-helpers

Each subpath of `@r_masseater/quinvaro` holds a few functions that several packages had written for themselves. They use only `effect` and the APIs that Node.js, Workers and browsers share, so import them instead of writing another copy.

## Setup

```sh
vp add @r_masseater/quinvaro effect
```

```ts
import { reasonOf } from "@r_masseater/quinvaro";
import { bearerToken, okOr } from "@r_masseater/quinvaro";
import { Effect, Option } from "effect";
import { HttpClient } from "effect/http";

const tokenOf = (request: Request): string => Option.getOrElse(bearerToken(request), () => "");

const fetchJson = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.flatMap(okOr((status, body) => new Error(`${url} answered ${status}: ${body}`))),
    Effect.flatMap((response) => response.json),
    Effect.mapError(reasonOf),
  );
```

## Core Patterns

### Choose the function

| Need                                                                      | Import                                                                                                                       |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Fail on a non-2xx response with its status and body                       | `okOr(toError)(response)` from `http`; any value with `status` and a `text` Effect works, such as an `HttpClientResponse`    |
| Wait until a server answers 2xx                                           | `isServing(probe, { timeout, poll? })` from `http`, where `probe` is any Effect of a value with `status`; it never fails     |
| Read `Authorization: Bearer <token>`                                      | `bearerToken(request): Option<string>` from `http`                                                                           |
| Read the `data:` lines of an event stream body                            | `sseData(text)` from `http`                                                                                                  |
| SHA-256 as lowercase hex                                                  | `sha256Of(string \| Uint8Array \| Uint8Array[])` from `encoding`                                                             |
| Gunzip bytes                                                              | `gunzip(bytes)` from `encoding`, failing with `GunzipFailed`                                                                 |
| Escape `&`, `"` and `<` in an attribute value                             | `escapeAttribute(value)` from `html`                                                                                         |
| Text, an attribute or the element test of a parse5 node                   | `textOf(node)`, `attributeOf(name)(element)`, `isElement(node)` from `html-tree`                                             |
| A message from an Error, a tagged error, a string or a `Cause`            | `reasonOf(failure)` from `cause`                                                                                             |
| Log a Cause under an event name                                           | `logCause(event)(cause)` from `cause`                                                                                        |
| 0 for NaN and infinities, an average                                      | `finiteOrZero(value)`, `mean(values): Option<number>` from `number`                                                          |
| Compute a value on first use                                              | `once(make)` from `once`                                                                                                     |
| Every string inside a JSON value                                          | `stringsIn(value)` from `json`                                                                                               |
| Any value as JSON, or as `String(value)` when JSON cannot hold it         | `toJson(value)` from `json`                                                                                                  |
| The named groups of a pattern, or one group of a match                    | `groupsOf(pattern)(text)`, `groupOf(name)(match)` from `match`, both as an `Option`                                          |
| A Markdown table from records                                             | `markdownTable(columns)(rows)` from `table`                                                                                  |
| The offset where the line at an offset starts                             | `lineStartAt(text, offset)` from `text`                                                                                      |
| `YYYY-MM-DD` that names a real day                                        | `isIsoDate(text)` from `date`                                                                                                |
| `m:ss` and `m:ss.t`                                                       | `clock(seconds)`, `preciseClock(seconds)` from `time`                                                                        |
| Dot product and unit vector                                               | `dot(left, right)`, `normalize(vector)` from `vector`                                                                        |
| The host and port of a URL string                                         | `hostOf(url): Option<string>` from `url`                                                                                     |
| Shared part of two half-open spans                                        | `overlap(left, right): Option<Span>`, `overlapLength(left, right)` from `span`                                               |
| A reproducible random sequence                                            | `lehmer(seed)` from `random`                                                                                                 |
| The nodes from a root down to the one at an offset                        | `pathAt({ children, span })(root, offset)` from `tree`                                                                       |
| Leading newline, a one-line excerpt, Claude text blocks, Japanese letters | `withoutLeadingNewline`, `excerpt({ max, firstLineOnly })`, `textBlocksOf(content)`, `japaneseLetterCount(text)` from `text` |

### Keep the caller's decision with the caller

These functions return facts and leave the decision to the caller. `japaneseLetterCount` counts letters and the caller compares the count with its own threshold. `okOr` takes `toError`, so each caller keeps its own error type. `isServing` returns `false` instead of failing, so the caller decides what an unreachable server means.

## Common Mistakes

### HIGH Stripping "Bearer " with replace

```ts
// Wrong: "Basic abc" comes back as a token
request.headers.get("authorization")?.replace("Bearer ", "");
```

`bearerToken` returns `Option.none()` for any other scheme and for a missing header, and takes the scheme in any case, because HTTP does (`bearer abc` and `Bearer abc` are the same).

### HIGH Reading the body only on success

`HttpClientResponse.filterStatusOk` fails without the body, so the error says only the status. `okOr` reads the body of a failed response and passes it to `toError`.

### MEDIUM Importing node:crypto or node:zlib in code that also runs on Workers

`sha256Of` uses Web Crypto and `gunzip` uses `DecompressionStream`, which every runtime has.

### MEDIUM Treating an empty average as 0

`mean([])` is `Option.none()`. Decide what an empty list means instead of dividing by zero or reporting 0.

## Completion

1. The change adds no local copy of a function listed in the table.
2. Code that runs on Workers or in a browser imports none of `node:crypto`, `node:zlib` and `node:path` for these needs.
3. Each failed HTTP call in the change reports the status and the body.

## 出典

- [HTTP](../../src/http/http.ts)
- [Encoding](../../src/encoding/encoding.ts)
- [Text](../../src/text/text.ts)
- [JSON](../../src/json/json.ts)
- [Matches](../../src/match/match.ts)
- [Tables](../../src/table/table.ts)
- [Causes](../../src/cause/cause.ts)
- [HTML trees](../../src/html-tree/html-tree.ts)

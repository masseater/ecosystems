---
name: embed-text-locally
description: Use when a Claude Code plugin hook, plugin script or other Node.js tool needs text embeddings computed on the user's own machine, for semantic search, ranking notes or documents against a question, or finding similar text, without an API key. Covers embed, prepare, warm, status, asQuery and asDocument from @r_masseater/node-repo/model-server, and dot from @r_masseater/quinvaro, which run EmbeddingGemma 2 in one resident process per user that every caller shares.
---

# embed-text-locally

`embed` from `@r_masseater/node-repo/model-server` sends texts to a model server that runs on the user's machine. The first call starts the server and downloads the model into the user's cache folder; later calls from any plugin or script reuse the same process, which exits after 15 minutes without requests. Never load a model inside a hook yourself.

## Setup

```sh
vp add @r_masseater/node-repo @r_masseater/quinvaro effect
```

The subpath bundles what it needs, and the inference runtime installs itself into the cache folder on first use.

```ts
import { asDocument, asQuery, embed } from "@r_masseater/node-repo/model-server";
import { dot } from "@r_masseater/quinvaro";

export const closestNote = async (question: string, notes: readonly string[]): Promise<string> => {
  const [queryVector = [], ...noteVectors] = await embed({
    texts: [asQuery(question), ...notes.map((text) => asDocument({ text }))],
  });
  const scores = noteVectors.map((vector) => dot(queryVector, vector));
  return notes[scores.indexOf(Math.max(...scores))] ?? "";
};
```

The vectors come back in the order of `texts`, each of unit length, so `dot` is the cosine similarity.

## Core Patterns

### Mark every text as a query or a document

EmbeddingGemma expects a task prefix. `asQuery(text)` produces `task: search result | query: <text>` and `asDocument({ text, title })` produces `title: <title> | text: <text>`, with `none` when there is no title. Wrap the search text with `asQuery` and every stored text with `asDocument`, both when indexing and when searching.

### Choose the size of the vectors

`dimensions` (default 768) keeps the leading dimensions and normalizes them again, so a smaller index stays comparable by `dot`. Store vectors made with one `dimensions`, model and dtype together; vectors from different settings are not comparable.

### Stay within the request limits

| Option          | Default | Limit                                                 |
| --------------- | ------- | ----------------------------------------------------- |
| `batchSize`     | 8       | at most 32 texts per request                          |
| `maxTokens`     | 512     | between 1 and 2048 tokens; longer texts are truncated |
| `timeoutMillis` | 30 000  | covers starting the server, downloading and embedding |

`embed` splits any number of texts into batches of `batchSize`, so a long list needs no batching of its own.

### Load the model before the first search

```ts
import { prepare, status, warm } from "@r_masseater/node-repo/model-server";

await warm({});
await prepare({ timeoutMillis: 600_000 });
const state = await status({});
console.log(state.running ? state.models : "not running");
```

- `warm` returns as soon as the server has accepted the request and loads the model in the background. Call it from a `SessionStart` hook so that the first `embed` does not wait for the download.
- `prepare` waits until the model is loaded; give it a long `timeoutMillis` in a setup command, because the first download takes longer than the default 30 seconds.
- `status` never starts the server. It returns `{ running: false }`, or `{ running: true, pid, models }`.

### Call it from Effect code

The functions return Promises. In an Effect program, wrap them:

```ts
import { embed } from "@r_masseater/node-repo/model-server";
import { Effect } from "effect";

export const vectorsOf = (texts: readonly string[]) => Effect.tryPromise(() => embed({ texts }));
```

## Common Mistakes

### HIGH: Embedding plain text without the prefixes

```ts
import { embed } from "@r_masseater/node-repo/model-server";

await embed({ texts: ["how do I add a table?", "Add a D1 table with a migration."] });
```

The model receives no task, and queries rank documents worse. Pass `asQuery(question)` and `asDocument({ text })`.

### HIGH: Sending every text in one request

`batchSize: texts.length` fails as soon as the list holds more than 32 texts, because the server refuses the request. Leave `batchSize` at its default or keep it at 32 or less.

### MEDIUM: Relying on the default timeout for the first call

On a machine without the model, the first `embed` downloads it and rejects with a timeout after 30 seconds. Call `warm` early or `prepare` with a longer `timeoutMillis`, and handle a rejected Promise in a hook by skipping the search rather than failing the hook.

### MEDIUM: Testing against the real model

A test that calls `embed` downloads the model. Test your ranking with vectors you write by hand, and check the real model by running a script that calls `embed`.

## Completion

- Run a script that calls `embed` with two documents and one query: it returns three vectors of the chosen length, and the closest document is the expected one.
- Run `status({})` afterwards: `running` is true and `models` names the model.
- If the call rejects with a timeout, run `prepare` with a longer `timeoutMillis` once and call again.

## 出典

- [the model-server entry](../../src/model-server.ts) and [its tests](../../src/model-server.test.ts)
- [the request limits](../../src/model-server/rpc.ts) and [the socket and cache location](../../src/model-server/location.ts)
- [the prefixes and truncation](../../src/embedding/text.ts) and [their tests](../../src/embedding/text.test.ts)
- [the task check](../../tests/skills/embed-text-locally/task.md)

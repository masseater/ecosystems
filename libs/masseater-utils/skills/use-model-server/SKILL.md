---
name: use-model-server
description: >
  Use when a Claude Code plugin hook or script needs a local model, such as text embeddings for
  search: the model-server subpath of @r_masseater/masseater-utils runs one resident process per user that every plugin shares,
  started on the first call and stopped when idle. Covers embed, warm, prepare, status and the
  EmbeddingGemma 2 prefixes.
metadata:
  type: core
  library: "@r_masseater/masseater-utils"
sources:
  - src/app/model-server*
  - src/entities/embedding/model/text.ts
---

# use-model-server

Loading a model takes seconds and gigabytes, and a hook runs as a new process each time. A plugin that loads its own model pays that on every hook and holds a second copy beside every other plugin. This subpath keeps one process per user that holds the models, so a hook pays only a socket round trip, about 35 ms for one query.

## Setup

```sh
bun add @r_masseater/masseater-utils
```

Commit the `bun.lock` that `bun add` writes. The package bundles what it needs; the inference runtime installs itself into the user's cache folder on the first call.

## Embed

```ts
import { asDocument, asQuery, dot, embed } from "@r_masseater/masseater-utils/model-server";

const prompt = "add a table to D1";
const [query] = await embed({ texts: [asQuery(prompt)], timeoutMillis: 2000 });
const documents = await embed({
  texts: [asDocument({ title: "db", text: "Schema, migrations and connections" })],
});
const score = dot(query, documents[0]);
```

- Prefix a search query with `asQuery` and a searched text with `asDocument({ title, text })`. Without the prefixes the model still works but ranks worse.
- Vectors are normalized, so `dot(query, document)` is the cosine similarity.
- Embed the documents once and keep their vectors keyed by a hash of their text. Embed only the query in a hook.
- Keep texts short. `maxTokens` defaults to 512; long batches use gigabytes of memory.

## Hooks

- Call `warm({})` from `SessionStart`. It returns at once and the server loads the model in the background.
- In `UserPromptSubmit` or `PostToolUse`, pass a short `timeoutMillis` and fall back to something without the model when `embed` rejects. The first run of a machine installs the runtime and downloads the model, which takes minutes.
- `status({})` says whether a server runs and which models it holds, without starting one.

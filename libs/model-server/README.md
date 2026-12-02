# @r_masseater/model-server

Runs local models for Claude Code plugin hooks in one resident process per user, starting it on the first call and stopping it once it is idle. Nothing leaves the machine.

Later calls reuse the process over a Unix socket, and several hooks that call at the same time share it. It embeds text with EmbeddingGemma 2 first. It requires Node.js 26 or later and `npm` on the `PATH`.

```sh
bun add @r_masseater/model-server
```

## Embed text

```ts
import { asDocument, asQuery, dot, embed } from "@r_masseater/model-server";

const [query] = await embed({ texts: [asQuery("add a table to D1")] });
const documents = await embed({
  texts: [asDocument({ title: "db", text: "Schema, migrations and connections" })],
});
const score = dot(query, documents[0]);
```

`asQuery` and `asDocument` add the task prefixes EmbeddingGemma 2 was trained with. Vectors are normalized, so `dot` is the cosine similarity. `dimensions` truncates them to 512, 256 or 128 and normalizes them again.

| Option          | Default                                | What it does                                       |
| --------------- | -------------------------------------- | -------------------------------------------------- |
| `dimensions`    | `768`                                  | The length of each vector.                         |
| `maxTokens`     | `512`                                  | Longer texts are cut to this many tokens.          |
| `batchSize`     | `8`                                    | Texts sent in one request. The server takes 32.    |
| `timeoutMillis` | `30000`                                | How long the call waits, including the first load. |
| `idleMillis`    | `900000`                               | How long a server it starts stays without calls.   |
| `model`         | `onnx-community/embeddinggemma-2-ONNX` | The model on Hugging Face.                         |
| `dtype`         | `q4`                                   | The quantization of the ONNX weights.              |

## Load the model ahead

The first call installs the inference runtime into the cache folder and downloads the model, which takes minutes once. Later starts load the model in a few seconds. Call `warm` from a `SessionStart` hook: it starts the server, asks it to load the model and returns at once.

```ts
import { warm } from "@r_masseater/model-server";

await warm({});
```

`prepare` does the same and waits until the model is loaded. `status` says whether a server runs, its process id and the models it holds.

## Where it keeps files

The runtime, the models and nothing else go under `$XDG_CACHE_HOME/model-server` or `~/.cache/model-server`. The socket is `$TMPDIR/model-server-<uid>/v1.sock` in a directory only the user can open.

## Agent skills

The package ships the agent skill `use-model-server` in `skills/`. Add `permissions: { "@r_masseater/model-server": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links it into the skill directories of your agents.

---
name: keep-local-state
description: Use when a Node.js tool, hook or script written with Effect must remember something on the user's machine between runs, such as a downloaded archive or model, a cloned repository, answers it computed before, or the time of its last run, or when two runs at the same time must not do the same work. Covers localDirectory, localStore and once from @r_masseater/node-repo/local-state. Not for files that belong to a project and are committed.
---

# keep-local-state

Name what you keep by its owner and a name. Where it lies, how a half-written download is hidden and how runs wait for each other stay inside.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared @effect/sql-sqlite-node
```

```ts
import { localDirectory } from "@r_masseater/node-repo/local-state";
import { run } from "@r_masseater/node-repo/process";

export const catalog = localDirectory({
  owner: "my-tool",
  name: "catalog-1.4.0",
  fill: (into) => run("git", ["clone", "--depth", "1", "https://example.com/catalog.git", into]),
});
```

`catalog` is an Effect of the path. The first run fills the directory, and every later run gets it at once.

## Core Patterns

### Choose by what you keep

| You keep                                  | Use                                     |
| ----------------------------------------- | --------------------------------------- |
| Files that another program reads          | `localDirectory({ owner, name, fill })` |
| A directory that you write to over time   | `localDirectory({ owner, name })`       |
| Values by key                             | `localStore({ owner, name })`           |
| Nothing, but only one run may do the work | `once({ owner, name }, work)`           |

Put everything that changes the content into `name`, such as a version. A new name fills a new directory. Any text is a name, a path or a sentence too: names that a file cannot have, or longer than 180 characters, are shortened to what a file can hold with a mark of the whole name at the end, and other names may also get a mark to avoid collisions, so two names never share a place.

`{ in: directory, name }` in place of `owner` keeps the state inside a directory you choose, such as `node_modules/.cache` of a project.

When the place cannot be used, such as a cache directory that is not writable, `localDirectory` and `once` fail with a `PlatformError` and `localStore` with a `SqlError`. Both name the file.

### Keep values

`localStore` is a layer for `KeyValueStore` of `effect/persistence`, and for `SqlClient` of the same database when you need a transaction or your own tables.

```ts
import { localStore } from "@r_masseater/node-repo/local-state";
import { Effect } from "effect";
import { KeyValueStore } from "effect/persistence";

const answers = localStore({ owner: "my-tool", name: "answers" });

export const remembered = (question: string) =>
  KeyValueStore.KeyValueStore.pipe(
    Effect.flatMap((store) => store.get(question)),
    Effect.provide(answers),
  );
```

### Let one run do the work

`once(place, work)` answers `Option.some(result)`, or `Option.none()` at once when another process is doing the work. The claim ends with the process, also when it is killed.

## Common Mistakes

### HIGH: Filling a directory after asking for it

```ts
const directory = yield * localDirectory({ owner: "my-tool", name: "catalog-1.4.0" });
if ((yield * fs.readDirectory(directory)).length === 0) {
  yield * download(directory);
}
```

A download that stops half way leaves some files, and every later run takes them for the whole. Pass the download as `fill`: a directory appears only when it is complete, and only one of several runs fills it.

### MEDIUM: Building the path yourself

`join(homedir(), ".cache", "my-tool")` ignores `XDG_CACHE_HOME`, so tests and sandboxes write into the real home directory.

## Completion

- The second run does not fill again.
- With `XDG_CACHE_HOME` set to an empty directory, everything the tool keeps appears under `<directory>/<owner>`.

## 出典

- [localDirectory](../../src/local-state/directory.ts) and [its tests, with the check of this skill](../../src/local-state/keep-local-state.boundary.test.ts)
- [localStore](../../src/local-state/store.ts) and [its tests](../../src/local-state/store.boundary.test.ts)
- [once](../../src/local-state/once.ts) and [the tests of the claim](../../src/local-state/lock.boundary.test.ts)
- [the task check](evals/downloaded-catalog/prompt.md)

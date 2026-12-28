---
name: read-repository
description: Use when a repository check written with Effect, such as a rule of msch or hime5, must read the files of a repository the way Git sees them (tracked, ignored, generated or changed since a revision), or when its test must build a temporary repository from file contents. Covers RepositoryFiles, nodeRepositoryFiles and the fixtures of @r_masseater/repo-kit.
---

# read-repository

`@r_masseater/repo-kit` gives a check one service, `RepositoryFiles`, for reading a repository. The check asks for files the way Git lists them, so it skips what `.gitignore` leaves out without walking `node_modules`.

## Setup

```sh
vp add @r_masseater/repo-kit @r_masseater/glossary @r_masseater/pnpm-files @r_masseater/quinvaro effect @effect/platform-node-shared @npmcli/package-json pathe tsrs
```

## Core Patterns

### Read files through the service

Ask for `RepositoryFiles` in the check and provide `nodeRepositoryFiles` once, where the program starts.

```ts
import { nodeRepositoryFiles } from "@r_masseater/repo-kit/node-repository-files";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Effect, Option } from "effect";

const readmes = Effect.gen(function* readmes() {
  const files = yield* RepositoryFiles;
  const listed = yield* files.trackedFiles(".", [":(glob)**/README.md"]);
  return yield* Effect.forEach(listed, (name) =>
    files.readFile(files.join(".", name)).pipe(Effect.map(Option.getOrElse(() => ""))),
  );
});

Effect.runPromise(readmes.pipe(Effect.provide(nodeRepositoryFiles)));
```

- `listedFiles(root)` lists every file Git would track, untracked ones included.
- `trackedFiles(root, pathspecs)` lists only the files in the index.
- `changedFiles(root, revision)` and `readAtRevision(root, revision, name)` compare with an earlier commit.

The lists are empty in a directory outside of a repository. When Git fails inside one, for example because the index is broken or the repository belongs to another user, they end the program with Git's message, so a check never passes on an empty list.

### Test with a temporary repository

Build the repository from a record of file names and contents, and run the test in `fixtureLayer`.

```ts
import { layer } from "@effect/vitest";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { fixtureLayer, gitRepositoryWith } from "@r_masseater/repo-kit/repository-fixtures";
import { Effect } from "effect";
import { expect } from "vite-plus/test";

layer(fixtureLayer)("tracked files", (it) => {
  it.effect("lists the committed README", () =>
    Effect.gen(function* listsReadme() {
      const files = yield* RepositoryFiles;
      const root = yield* gitRepositoryWith({ "README.md": "# demo\n" });
      const tracked = yield* files.trackedFiles(root, ["README.md"]);
      expect(tracked).toStrictEqual(["README.md"]);
    }),
  );
});
```

`directoryWith` writes the files without Git, and `changedRepositoryWith(before, after)` commits `before` and leaves `after` uncommitted.

## Common Mistakes

- Walking the directory with `walkDirectory` to find source files. It reads `node_modules` and ignored output; use `listedFiles` or `trackedFiles`.
- Providing `nodeRepositoryFiles` inside each check. Provide it once at the entry point so tests can swap in `fixtureLayer`.

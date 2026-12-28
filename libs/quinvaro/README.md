# @r_masseater/quinvaro

Small functions that run the same on Node.js, Cloudflare Workers and browsers.

```sh
vp add @r_masseater/quinvaro effect
```

## Core Concepts

- **Portable function**: code that needs no Node.js API, so it runs on Node.js, Cloudflare Workers and browsers.
- **Path string**: a slash-separated text that is read without a file system.

## Paths and globs

`@r_masseater/quinvaro` reads slash-separated path strings without a file system, and `@r_masseater/quinvaro/glob` matches them against glob patterns.

```ts
import { baseName, below, extensionOf, trimSlashes } from "@r_masseater/quinvaro";
import { selects } from "@r_masseater/quinvaro/glob";

baseName("libs/msch/package.json");
below("libs/msch")("libs/msch/src/index.ts");
extensionOf("src/index.test.ts");
trimSlashes({ trailing: true })("docs/guide/");
selects(["src/**/*.test.ts", "!src/**/fixtures/**"])("src/path/path.test.ts");
```

## Everything else

`@r_masseater/quinvaro` also exports these functions.

| For                 | Functions                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Text                | `withoutLeadingNewline`, `excerpt`, `textBlocksOf`, `japaneseLetterCount`, `lineStartAt` |
| Regular expressions | `groupOf`, `groupsOf`                                                                    |
| Markdown            | `markdownTable`                                                                          |
| JSON                | `toJson`, `stringsIn`                                                                    |
| HTTP                | `okOr`, `isServing`, `bearerToken`, `sseData`                                            |
| Bytes               | `sha256Of`, `gunzip`                                                                     |
| HTML                | `escapeAttribute`, and `textOf`, `attributeOf` and `isElement` for parse5-shaped nodes   |
| Failures            | `reasonOf`, `logCause`                                                                   |
| Numbers             | `finiteOrZero`, `mean`, `lehmer`                                                         |
| Dates and times     | `isIsoDate`, `clock`, `preciseClock`                                                     |
| Vectors             | `dot`, `normalize`                                                                       |
| URLs                | `hostOf`                                                                                 |
| Spans and trees     | `overlap`, `overlapLength`, `pathAt`                                                     |
| Lazy values         | `once`                                                                                   |

## Agent skills

The skills in `skills/` describe when to use each function and the mistakes they prevent. Add `permissions: { "@r_masseater/quinvaro": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

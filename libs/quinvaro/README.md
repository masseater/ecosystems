# @r_masseater/quinvaro

Small functions that run the same on Node.js, Cloudflare Workers and browsers.

```sh
npm i @r_masseater/quinvaro effect
```

## Paths and globs

`@r_masseater/quinvaro/path` reads slash-separated path strings without a file system, and `@r_masseater/quinvaro/glob` matches them against glob patterns.

```ts
import { selects } from "@r_masseater/quinvaro/glob";
import { baseName, below, extensionOf, trimSlashes } from "@r_masseater/quinvaro/path";

baseName("libs/msch/package.json");
below("libs/msch")("libs/msch/src/index.ts");
extensionOf("src/index.test.ts");
trimSlashes({ trailing: true })("docs/guide/");
selects(["src/**/*.test.ts", "!src/**/fixtures/**"])("src/path/path.test.ts");
```

## Other subpaths

| Subpath     | Exports                                                                   |
| ----------- | ------------------------------------------------------------------------- |
| `text`      | `withoutLeadingNewline`, `excerpt`, `textBlocksOf`, `japaneseLetterCount` |
| `http`      | `okOr`, `isServing`, `bearerToken`, `sseData`                             |
| `encoding`  | `sha256Of`, `gunzip`, `GunzipFailed`                                      |
| `html`      | `escapeAttribute`                                                         |
| `html-tree` | `textOf`, `attributeOf`, `isElement` for parse5-shaped nodes              |
| `cause`     | `reasonOf`, `logCause`                                                    |
| `number`    | `finiteOrZero`, `mean`                                                    |
| `once`      | `once`                                                                    |
| `json`      | `stringsIn`                                                               |
| `date`      | `isIsoDate`                                                               |
| `time`      | `clock`, `preciseClock`                                                   |
| `vector`    | `dot`, `normalize`                                                        |
| `url`       | `hostOf`                                                                  |
| `span`      | `overlap`, `overlapLength`                                                |
| `random`    | `lehmer`                                                                  |
| `tree`      | `pathAt`                                                                  |

The skills in `skills/` describe when to use each function and the mistakes they prevent.

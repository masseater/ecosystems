---
name: read-path-strings
description: Use when TypeScript code that runs on Node.js, Cloudflare Workers or a browser must read slash-separated path strings or match them against globs without node:path - the base name, extension or parent of a path, whether a path lies inside a directory, the part of a path below a directory, trimming slashes or a prefix, recognizing test files and relative import specifiers, or selecting paths with include and exclude globs. Covers @r_masseater/quinvaro and @r_masseater/quinvaro/glob.
---

# read-path-strings

`@r_masseater/quinvaro` treats a path as a string of segments separated by `/`. It never touches a file system and never resolves `.` or `..`, so the same call gives the same answer on every runtime. `@r_masseater/quinvaro/glob` compiles glob patterns once and returns a predicate.

## Setup

```sh
vp add @r_masseater/quinvaro effect
```

```ts
import { below, isWithin, toPosix } from "@r_masseater/quinvaro";
import { Option } from "effect";

const insideRoot = (root: string, file: string): boolean =>
  Option.isSome(below(toPosix(root))(toPosix(file))) || toPosix(root) === toPosix(file);
```

`insideRoot("libs\\msch", "libs\\msch\\src\\index.ts")` is `true` and `insideRoot("libs/msch", "libs/msch-tools/a.ts")` is `false`. `isWithin(directory)(path)` answers the same question for paths that already use `/`.

## Core Patterns

### Read one part of a path

| Function                  | `"libs/msch/src/index.test.ts"` gives                                      |
| ------------------------- | -------------------------------------------------------------------------- |
| `baseName(path)`          | `"index.test.ts"`                                                          |
| `stem(name)`              | `"index"` (everything before the first dot)                                |
| `extensionOf(path)`       | `Option.some(".ts")` (from the last dot of the base name; `.env` has none) |
| `withoutExtension(path)`  | `"libs/msch/src/index.test"`                                               |
| `parent(path)`            | `"libs/msch/src"`                                                          |
| `segments(path)`          | `["libs", "msch", "src", "index.test.ts"]`                                 |
| `afterFirstSegment(path)` | `"msch/src/index.test.ts"`                                                 |
| `ancestors(path)`         | `["libs/msch/src", "libs/msch", "libs", ""]`                               |

For an absolute path the topmost directory is `/`: `parent("/etc")` is `"/"`, `ancestors("/etc/ssl")` is `["/etc", "/", ""]`, and `parent("/")` is `""`, so a loop that climbs with `parent` ends at the empty string.

`hasExtension([".ts", ".tsx"])(path)` tests the extension against a list, `isTestFile(path)` tests for the `.test` suffix before any script extension, and `isTestFile(path, { suffixes })` takes your own list.

### Relate a path to a directory

- `isWithin(directory)(path)` is true for the directory itself and everything below it. `""` and `"."` hold every path, `"/"` holds every absolute path, and `libs` and `libs/` are the same directory.
- `isInside(directory)(path)` excludes the directory itself.
- `withinAny(directories)(path)` is `isWithin` for a list.
- `below(directory)(path)` returns `Option` of the rest of the path when `isInside(directory)(path)` holds, and `relativeTo(root)(file)` does the same after turning backslashes into `/`.

### Edit a path string

- `toPosix(path)` replaces every backslash.
- `decodedSegment(segment)` percent-decodes a path segment once and returns it unchanged when it contains a malformed `%`.
- `join(directory)(name)` puts one `/` between the two and skips an empty one. `joinAll(parts)` puts `/` between all parts, empty ones too.
- `withoutPrefix(prefix)(text)` and `withoutSuffix(suffix)(text)` remove an affix only when it is there; `afterPrefix(prefix)(text)` returns `Option` instead.
- `trimSlashes({ leading, trailing })(path)` removes runs of `/` at the chosen ends.
- `startsWithAny`, `endsWithAny` and `includesAny` take a list of strings and return a predicate.
- `isRelativeSpecifier(specifier)` is true for `.` and `..` and for specifiers that start with `./` or `../`. Subpath imports that start with `#/`, absolute paths and bare package names are not relative.

### Select paths with globs

```ts
import { matcher, selects } from "@r_masseater/quinvaro/glob";

const anyTest = matcher(["**/*.test.ts", "**/*.test.tsx"]);
const sources = selects(["src/**/*.ts", "!src/**/*.test.ts"]);
```

`matcher` is true when any pattern matches. `selects` is true when a pattern without `!` matches and no pattern with `!` matches. Both match dot files. Build the predicate once, outside the loop that tests each path.

## Common Mistakes

### HIGH Testing containment with startsWith

```ts
// Wrong: "libs/msch-tools/a.ts" counts as inside "libs/msch"
path.startsWith(directory);
```

Use `isWithin(directory)(path)` or `below(directory)(path)`, which require the `/` after the directory.

### HIGH Importing node:path in code that runs on Workers or in a browser

`node:path` is not there in a browser, and in Workers it needs the Node.js compatibility flag. On Windows it also answers with backslashes. Use these functions, and call `toPosix` on paths that come from the operating system.

### MEDIUM Writing the extension check by hand

`name.split(".").pop()` returns the whole name for `README` and `"env"` for `.env`. `extensionOf` returns `Option.none()` for both.

### MEDIUM Compiling globs for every path

`matcher(patterns)` and `selects(patterns)` compile the patterns when called. Calling them inside a loop compiles them again for each path.

## Completion

1. No file in the change imports `node:path` or `pathe` to read a path string that this skill covers.
2. Containment checks go through `isWithin`, `isInside`, `withinAny`, `below` or `relativeTo`.
3. The tests of the change include a directory whose name is a prefix of another, such as `libs/msch` and `libs/msch-tools`.

## 出典

- [Path functions](../../src/path/path.ts)
- [Glob functions](../../src/glob/glob.ts)

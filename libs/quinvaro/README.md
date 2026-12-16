# @r_masseater/quinvaro

Small functions that run the same on Node.js, Cloudflare Workers and browsers.

```sh
npm i @r_masseater/quinvaro effect
```

## Paths

`@r_masseater/quinvaro/path` reads slash-separated path strings. It never touches a file system.

```ts
import { baseName, below, isInside } from "@r_masseater/quinvaro/path";

baseName("libs/msch/package.json");
below("libs/msch")("libs/msch/src/index.ts");
isInside("libs")("libs/msch");
```

## Globs

`@r_masseater/quinvaro/glob` matches paths against glob patterns. `selects` also takes `!` patterns that exclude.

```ts
import { selects } from "@r_masseater/quinvaro/glob";

const tests = selects(["src/**/*.test.ts", "!src/**/fixtures/**"]);
tests("src/path/path.test.ts");
```

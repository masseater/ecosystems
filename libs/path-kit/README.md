# @r_masseater/path-kit

Reads slash-separated path strings.

```ts
import { baseName, below, isInside } from "@r_masseater/path-kit";

baseName("libs/msch/package.json");
below("libs/msch")("libs/msch/src/index.ts");
isInside("libs")("libs/msch");
```

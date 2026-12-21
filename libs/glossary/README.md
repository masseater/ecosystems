# @r_masseater/glossary

String values whose meaning is the same wherever they appear: file extensions, file names and Git refs.

```sh
vp add @r_masseater/glossary
```

```ts
import { MARKDOWN_EXTENSION, PACKAGE_JSON_FILE } from "@r_masseater/glossary";

`README${MARKDOWN_EXTENSION}`;
`libs/msch/${PACKAGE_JSON_FILE}`;
```

Test files are named with `TEST_FILE_MARKER` before one of `TEST_FILE_EXTENSIONS`, so a Vitest `test.include` can be written from them.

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

Test files are named with `TEST_FILE_MARKER` before one of the JavaScript and TypeScript extensions in `SCRIPT_EXTENSIONS`, so a Vitest `test.include` can be written from them.

## Core Concepts

- **Glossary value**: a string that means the same everywhere, such as an extension or a well-known file name. A value whose meaning depends on the context is left out.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/glossary": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

MIT

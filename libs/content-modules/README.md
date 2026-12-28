# @r_masseater/content-modules

Imports files of your own text format from TypeScript, with exact types and errors at the right place.

```ts
import kv from "./settings.kv";

kv.port;
```

You say how the text of one file becomes code and types. Vite, Vitest, plain Node.js scripts, the editor and `tsc` then all read the format through that one definition.

```sh
vp add @r_masseater/content-modules @r_masseater/quinvaro effect @effect/platform-node-shared ts-content-mapper
```

```ts
import { defineFormat } from "@r_masseater/content-modules";
import { Effect } from "effect";

export const greetingFormat = defineFormat({
  name: "greeting",
  extension: ".greeting",
  unreadable: "declare const greeting: string;\nexport default greeting;\n",
  read: ({ content }) => {
    const end = content.trimEnd().length;
    if (end === 0) {
      return Effect.succeed({ issues: [{ start: 0, end: 0, message: "write a greeting" }] });
    }
    const greeting = content.slice(0, end);
    return Effect.succeed({
      code: `export default ${JSON.stringify(greeting)};\n`,
      declaration: [
        "declare const greeting: ",
        { name: greeting, start: 0, end },
        ";\nexport default greeting;\n",
      ],
    });
  },
});
```

| Reader               | Line to write                                                       |
| -------------------- | ------------------------------------------------------------------- |
| Vite and Vitest      | `greetingFormat.vite()` in `plugins`                                |
| Node.js              | `greetingFormat.register(import.meta.url)` in a file for `--import` |
| The editor and `tsc` | `runMapper(greetingFormat)` in the content mapper of the package    |

## Core Concepts

- **Format**: a name, a file extension and the way to read one file.
- **Reading**: what one file means: the code that the import runs, the declaration that describes it, and the issues to report.
- **Declaration part**: a piece of the declaration, either TypeScript text or a place in the source file, so that rename, go to definition and errors lead back to the file.

`read` is an Effect that may use `FileSystem` and `Path`. Every other file that it looks at is watched, and so is every directory that it lists.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/content-modules": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)

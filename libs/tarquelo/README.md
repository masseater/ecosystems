# @r_masseater/tarquelo

Writes the types of your Effect Schema definitions in Rust and C#.

One command writes the files. The same command with `--check` reports files that no longer match the schemas, and Rust files that declare a generated type by hand.

```sh
vp add -D @r_masseater/tarquelo @r_masseater/node-repo @r_masseater/quinvaro effect
vp add -D @vscode/tree-sitter-wasm
vp add -D quicktype-core
```

The second line is for Rust and the third for C#.

```ts
import { csharp, generates, rust } from "@r_masseater/tarquelo";
import { Schema } from "effect";

const Message = Schema.Struct({ text: Schema.String, sentAt: Schema.Int }).annotate({
  identifier: "Message",
});

export const command = generates("codegen", [
  rust({
    output: new URL("../src-tauri/src/protocol.rs", import.meta.url),
    types: { Message },
    constants: { PROTOCOL_VERSION: 3 },
  }),
  csharp({
    output: new URL("../unity/Protocol.g.cs", import.meta.url),
    namespace: "Sample.Protocol",
    json: "SystemTextJson",
    types: { Message },
    constants: { Protocol: { Version: 3 } },
  }),
]);
```

`command` is a command of Effect. Start it with `start` of `@r_masseater/node-repo/command`.

## Core Concepts

- **Output**: one generated file: where it goes, and the types and constants that it holds.
- **Check**: the command with `--check`. It writes nothing, prints what is wrong and fails.
- **Hand-written copy**: a Rust declaration next to a generated file that has the name of a generated type.

The Rust types read and write the same JSON as the schemas, through serde. The C# types do the same through Newtonsoft.Json or System.Text.Json.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/tarquelo": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)

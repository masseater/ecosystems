---
name: generate-shared-types
description: Use when TypeScript exchanges JSON with Rust or C# and the other side needs types or constants that match Effect Schema definitions, for example a Tauri app and its web view, a Unity or .NET plugin that talks to a Node.js process, or a protocol shared between them; when generated code must be kept up to date by a check in CI; or when Rust code declares by hand a type that the schemas already define. Covers generates, rust and csharp from @r_masseater/tarquelo.
---

# generate-shared-types

Write the shared types once as Effect Schema. `generates` makes a command that writes them in the other languages, and the same command with `--check` fails when a file is out of date.

## Setup

```sh
vp add -D @r_masseater/tarquelo @r_masseater/node-repo @r_masseater/quinvaro effect
vp add -D @vscode/tree-sitter-wasm
vp add -D quicktype-core
```

Rust needs `@vscode/tree-sitter-wasm`, and C# needs `quicktype-core`. The Rust crate needs `serde` with the `derive` feature, and `serde_json` when a schema uses `Schema.Unknown` or another JSON value. Turn on the `float_roundtrip` feature of `serde_json` when a fraction must come back exactly: without it, about one in ten ordinary fractions is read one step off in its last digit.

```ts
import { rust, generates } from "@r_masseater/tarquelo";
import { Schema } from "effect";

const Kind = Schema.Literals(["note", "reply"]).annotate({ identifier: "Kind" });

const Author = Schema.Struct({ displayName: Schema.String }).annotate({ identifier: "Author" });

const Message = Schema.Struct({ author: Author, kind: Kind, sentAt: Schema.Int }).annotate({
  identifier: "Message",
});

export const command = generates("codegen", [
  rust({
    output: new URL("../src-tauri/src/protocol.rs", import.meta.url),
    types: { Message },
    constants: { PROTOCOL_VERSION: 3 },
  }),
]);
```

Save it as `src/codegen-command.ts`, and write the program that runs it as `bin/codegen.ts`:

```ts
import { start } from "@r_masseater/node-repo/command";

import manifest from "../package.json" with { type: "json" };

start(manifest, import("../src/codegen-command.ts"));
```

`node bin/codegen.ts` writes the file and `node bin/codegen.ts --check` only checks it. The output holds `pub struct Message`, the types it uses and `pub const PROTOCOL_VERSION: i64 = 3;`.

## Core Patterns

### Give every struct and union an identifier

A schema in `types` is named after its key when it has no identifier, but a struct nested inside another schema has no name to take. Annotate every struct and union with `identifier`, and refer to the named schema from the outer one. Two different schemas with the same identifier are refused.

### Know what each schema becomes in Rust

| Effect Schema                                                        | Rust                                                                                |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Schema.Struct` with `identifier`                                    | `pub struct`, camelCase keys renamed by serde                                       |
| `Schema.Literals` of strings                                         | `pub enum` with the serde rename rule that reproduces them, plus string conversions |
| `Schema.Union` of `Schema.TaggedStruct`s                             | `#[serde(tag = "_tag")]` enum with struct variants                                  |
| `Schema.Int`, with `isInt32()`, `isUint32()` or `>= 0`               | `i64`, `i32`, `u32`, `u64`                                                          |
| `Schema.Finite`                                                      | `f64`                                                                               |
| `Schema.NullOr(x)`                                                   | `Option<x>`                                                                         |
| `Schema.optionalKey(x)` or `Schema.optional(x)`                      | `Option<x>`, skipped when `None`                                                    |
| `Schema.optionalKey(Schema.NullOr(x))`                               | `Option<Option<x>>`: `None` is a missing key, `Some(None)` is `null`                |
| `Schema.Array(x)`, `Schema.Record(Schema.String, x)`, `Schema.Tuple` | `Vec<x>`, `BTreeMap<String, x>`, a tuple                                            |
| `Schema.Unknown`                                                     | `serde_json::Value`                                                                 |
| a primitive with `identifier`, such as a branded string              | `pub type UserId = String;`                                                         |
| a transformation such as `Schema.DateTimeUtcFromString`              | its encoded side, here `String`                                                     |

A `description` annotation becomes a doc comment. Rust keywords and awkward keys get valid names with a serde rename.

### Know what Rust reads differently

- Rust reads the shape, not the checks. A length, a pattern or a range other than those of the integer types is not looked at, and a single literal such as `Schema.Literal("v1")` outside a tag is a plain `String`, `i64` or `bool` that takes every value. Compare a version field yourself.
- An `Option` field takes `null` even where the schema only lets the key be missing, and a missing key even where the schema wants `null`.
- C# has one `null` for a missing key and for `null`. Do not give the two different meanings in a protocol that C# reads.
- serde refuses a string that holds half of a surrogate pair, which JavaScript allows.

### Add derives and share types between crates

- `derive: ["specta::Type"]` adds derives after the default `Debug, Clone, PartialEq, Serialize, Deserialize`, imports their paths and, for specta, types 64-bit integers as numbers.
- `external: { Span: "shared::protocol::Span" }` imports `Span` from another crate instead of generating it.

### Write C# files

```ts
import { csharp } from "@r_masseater/tarquelo";
import { Schema } from "effect";

const State = Schema.Struct({ hp: Schema.Int }).annotate({ identifier: "State" });

export const unity = csharp({
  output: new URL("../unity/Protocol.g.cs", import.meta.url),
  namespace: "Sample.Protocol",
  json: "NewtonSoft",
  types: { State },
  constants: { Ports: { Base: 4000 } },
  declarations: (nameOf) => [`public delegate void StateChanged(${nameOf("State")} state);`],
});
```

- `json` names the library that the C# code reads JSON with: `"NewtonSoft"` or `"SystemTextJson"`.
- `constants` becomes one static class for each key.
- `declarations` adds lines of your own to the namespace. `nameOf(key)` gives the C# name of an entry of `types`.

### Run the check in CI

Run the command with `--check` in the repository's verify task. It prints:

- `stale-output` when a file is missing or differs from what the schemas generate;
- `hand-written-copy` when another `.rs` file in the directory of the output declares a `struct`, `enum`, `type`, `const` or `static` with a generated name.

The command fails with `UnsupportedSchema` (`path`, `reason`) when a schema cannot become a type of the language.

## Common Mistakes

### HIGH: Nesting an anonymous struct

```ts
import { Schema } from "effect";

export const Message = Schema.Struct({
  author: Schema.Struct({ displayName: Schema.String }),
  sentAt: Schema.Int,
}).annotate({ identifier: "Message" });
```

Generating Rust fails with `UnsupportedSchema` at `Message.author`: "a struct needs an identifier". Give the inner struct its own `identifier`.

### HIGH: A union of anything other than string literals or tagged structs

For Rust, `Schema.Literals([1, 2])`, or a union of structs without a shared literal tag, is refused. The tag must be a required key. Use string literals, or `Schema.TaggedStruct` members.

### HIGH: Shapes that Rust or serde has no form for

These are refused as well:

- a tuple with an optional element, and a struct that also has a record in it;
- a type that is only a list or a record of itself, such as an array of itself: put a struct in the circle;
- a record keyed by fractions, and a record keyed by whole numbers anywhere inside a tagged union, which serde cannot read;
- an identifier that is no Rust type name, that the generated code uses itself (`Option`, `String`, `Vec`), or that an added derive has;
- two constants that become one Rust name, and constants that are `NaN` or infinite.

### MEDIUM: Editing the generated file or copying a type into another file

The next check reports `stale-output` or `hand-written-copy`. Change the schema and generate again.

## Completion

- The command exits with 0, and `cargo check` or the C# build accepts the generated file.
- The command with `--check` exits with 0 right after generating, and fails after a schema change until you generate again.
- For a protocol that crosses the boundary, round-trip a sample: encode it with the schema in TypeScript, read and write it on the other side, and compare the JSON.

## 出典

- [generates](../../src/generate-files/generates.ts) and [its tests](../../src/generate-files/generates.boundary.test.ts)
- [the generated Rust](../../src/write-rust/rust-source.test.ts), [its rendering](../../src/write-rust/rendering.test.ts), [the refusals](../../src/write-rust/refusals.test.ts) and [the serde round trip](../../src/write-rust/conformance.test.ts)
- [the generated C#](../../src/write-csharp/csharp-source.test.ts)
- [the hand-written copies](../../src/find-copies/copies.boundary.test.ts)
- [the task check](../../tests/skills/generate-shared-types/task.md)

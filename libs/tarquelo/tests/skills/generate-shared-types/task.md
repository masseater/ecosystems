# Share a message type with Rust

## Task

Define `Message` (with an author that has a display name, a kind of `note` or `reply`, and an integer `sentAt`) as Effect Schema, so that `rust` can write it for a Tauri app.

## Fixture

None; the solution is the record of schemas given to `types`.

## Check

[The check](../../../src/write-rust/generate-shared-types.test.ts) generates Rust from each solution, under the describe block `skill task: generate-shared-types`.

- Expected: `MESSAGE_SOLUTIONS.correct` gives `pub struct Author`, `pub author: Author`, `pub sent_at: i64` and `pub enum Kind`.
- The mistake the skill warns about: `MESSAGE_SOLUTIONS.anonymousAuthor` nests the author as a struct without an identifier, and generating fails with `UnsupportedSchema` at `Message.author`.

# Share a message type with Rust

## Task

Define `Message` (with an author that has a display name, a kind of `note` or `reply`, and an integer `sentAt`) as Effect Schema in `protocol.ts`, so that `rust-targets.ts` can generate `rust/src/protocol.rs` and check it.

## Fixture

`rust-targets.ts`, which passes every export of `protocol.ts` to `syncRust`. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `generate-rust-types: a message type shared with Rust`.

- Expected: Writing succeeds, the check right after it passes, and the file declares `pub struct Author`, `pub author: Author`, `pub sent_at: i64` and `pub enum Kind`.
- The mistake the skill warns about: A `protocol.ts` that nests the author as an anonymous struct fails with `UnsupportedSchema` and writes no file.

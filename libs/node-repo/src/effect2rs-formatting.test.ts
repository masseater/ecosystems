import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, Record, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { conformance } from "./effect2rs-conformance.test.support.ts";
import { effect2rs } from "./effect2rs.ts";

/**
 * Milliseconds each case may take, since rustfmt runs as a child process.
 * @hime5 node-repo.test.effect2rs-formatting.rustfmt-timeout
 */
const RUSTFMT_TIMEOUT = 60_000;

/**
 * Arguments that make rustfmt print the 2024-edition formatting of standard input.
 * @hime5 node-repo.test.effect2rs-formatting.rustfmt-arguments
 */
const RUSTFMT = ["--edition", "2024", "--emit", "stdout", "--quiet"];

/** Formats Rust source by piping it through the rustfmt command. */
const rustfmt = Effect.fn("rustfmt")(function* rustfmt(source: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const stdin = Stream.succeed(new TextEncoder().encode(source));
  return yield* spawner.string(ChildProcess.make("rustfmt", RUSTFMT, { stdin }));
});

/** Enum whose variants fit on one line each. */
const Short = Schema.Union([
  Schema.TaggedStruct("Unit", {}),
  Schema.TaggedStruct("Point", { x: Schema.Finite, y: Schema.Finite }),
]).annotate({ identifier: "Short" });

/** Enum with a variant whose fields are too long for one line. */
const Forced = Schema.Union([
  Schema.TaggedStruct("Point", { x: Schema.Finite }),
  Schema.TaggedStruct("Wide", {
    aVeryLongFieldName: Schema.String,
    anotherLongFieldName: Schema.String,
  }),
]).annotate({ identifier: "Forced" });

/** Enum with variant names that need raw identifiers or renames. */
const Attributed = Schema.Union([
  Schema.TaggedStruct("self", {}),
  Schema.TaggedStruct("Self", { note: Schema.String }),
]).annotate({ identifier: "Attributed" });

/** Enum carrying documentation on the type, a variant and a multi-line field. */
const Documented = Schema.Union([
  Schema.TaggedStruct("Plain", { x: Schema.Finite }),
  Schema.TaggedStruct("Noted", {
    x: Schema.Finite.annotate({ description: "A coordinate.\nSecond line." }),
  }).annotate({ description: "A noted variant." }),
]).annotate({ identifier: "Documented", description: "Variants with docs." });

/** Enum with integer and unknown fields whose Rust types are widened. */
const Widened = Schema.Union([
  Schema.TaggedStruct("At", { at: Schema.Int }),
  Schema.TaggedStruct("Free", { value: Schema.Unknown }),
]).annotate({ identifier: "Widened" });

/** Enum with variants exactly at and just past the line width limit. */
const Exactly = Schema.Union([
  Schema.TaggedStruct("Fits", { aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: Schema.Boolean }),
  Schema.TaggedStruct("Overflows", { aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: Schema.Boolean }),
  Schema.TaggedStruct("Empty", {}),
]).annotate({ identifier: "Exactly" });

/**
 * Every schema group whose generated Rust must already match rustfmt output.
 * @hime5 node-repo.test.effect2rs-formatting.cases
 */
const cases = {
  conformance,
  short: { Short },
  forced: { Forced },
  attributed: { Attributed },
  documented: { Documented },
  widened: { Widened },
  exactly: { Exactly },
};

layer(nodeServices)("rustfmt", (it) => {
  it.effect.each(Record.toEntries(cases))(
    "%s is already formatted the way rustfmt formats it",
    ([, definitions]) =>
      Effect.gen(function* body() {
        const plain = yield* effect2rs({ header: "// test", definitions });
        const specta = yield* effect2rs({
          header: "// test",
          derive: ["specta::Type", "schemars::JsonSchema"],
          definitions,
        });
        const formattedPlain = yield* rustfmt(plain);
        const formattedSpecta = yield* rustfmt(specta);

        expect(formattedPlain).toBe(plain);
        expect(formattedSpecta).toBe(specta);
      }),
    RUSTFMT_TIMEOUT,
  );
});

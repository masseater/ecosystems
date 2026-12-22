import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { rust } from "./rust.ts";

/** @hime5 tarquelo.test.generate-shared-types.kind */
const Kind = Schema.Literals(["note", "reply"]).annotate({ identifier: "Kind" });

/** @hime5 tarquelo.test.generate-shared-types.author */
const Author = Schema.Struct({ displayName: Schema.String });

/** @hime5 tarquelo.test.generate-shared-types.solutions */
const MESSAGE_SOLUTIONS = {
  correct: {
    Message: Schema.Struct({
      author: Author.annotate({ identifier: "Author" }),
      kind: Kind,
      sentAt: Schema.Int,
    }).annotate({ identifier: "Message" }),
  },
  anonymousAuthor: {
    Message: Schema.Struct({ author: Author, kind: Kind, sentAt: Schema.Int }).annotate({
      identifier: "Message",
    }),
  },
};

const generated = (
  types: Parameters<typeof rust>[0]["types"],
): ReturnType<ReturnType<typeof rust>["generated"]> =>
  rust({ output: new URL("file:///protocol.rs"), types }).generated("// test");

describe("skill task: generate-shared-types", () => {
  it.effect("named schemas become Rust types", () =>
    Effect.gen(function* correct() {
      const { source } = yield* generated(MESSAGE_SOLUTIONS.correct);

      expect(source).toContain("pub struct Author {");
      expect(source).toContain("    pub author: Author,");
      expect(source).toContain("    pub sent_at: i64,");
      expect(source).toContain("pub enum Kind {");
    }),
  );

  it.effect("a nested struct without an identifier is refused", () =>
    Effect.gen(function* anonymousAuthor() {
      const refused = yield* Effect.flip(generated(MESSAGE_SOLUTIONS.anonymousAuthor));

      expect(refused).toMatchObject({ _tag: "UnsupportedSchema", path: "Message.author" });
    }),
  );
});

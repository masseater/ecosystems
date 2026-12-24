import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { defineLanguage, guideOf } from "./index.ts";

/** @hime5 quorvane.language.test-size */
const Size = Schema.Struct({ width: Schema.Finite }).annotate({ identifier: "Size" });
/** @hime5 quorvane.language.test-circle-node */
const Circle = Schema.TaggedStruct("circle", { size: Size });
/** @hime5 quorvane.language.test-square-node */
const Square = Schema.TaggedStruct("square", { size: Size });
/** @hime5 quorvane.language.test-label-node */
const Label = Schema.Struct({ text: Schema.String });

const guideFor = (nodes: Parameters<typeof guideOf>[0]["nodes"]): ReturnType<typeof guideOf> =>
  guideOf(
    defineLanguage<unknown>({
      name: "shapes",
      from: "shapes",
      nodes,
      roots: ["circle"],
      schema: Schema.Unknown,
      rules: [],
      outputs: {},
    }),
  );

describe(guideOf, () => {
  it.effect("writes calls with the same argument and their shared definition once", () =>
    Effect.gen(function* writesTheSameArgumentOnce() {
      const guide = yield* guideFor({ circle: Circle, square: Square });

      expect(guide).toContain('- circle, square: {"type":"object"');
      expect(guide).toContain('- Size: {"type":"object"');
    }),
  );

  it.effect("leaves out the sections that have nothing to say", () =>
    Effect.gen(function* leavesOutEmptySections() {
      const guide = yield* guideFor({ label: Label });

      expect(guide).not.toContain("Definitions");
      expect(guide).not.toContain("Rules");
    }),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, HashMap, Schema } from "effect";

import { NotAnObject } from "#/render-csharp/not-an-object.ts";

import { csharpTypes } from "./effect2cs.ts";

/** @hime5 node-repo.test.effect2cs.point */
const Point = Schema.Struct({ x: Schema.Finite, label: Schema.String }).annotate({
  identifier: "Point",
});

/** @hime5 node-repo.test.effect2cs.kind */
const Kind = Schema.Literals(["circle", "square"]);

/** @hime5 node-repo.test.effect2cs.one-root */
const ONE_ROOT = 1;

describe("csharpTypes", () => {
  it.effect("writes a C# class for an object root in the given namespace", () =>
    Effect.gen(function* writesClass() {
      const { lines, names } = yield* csharpTypes({
        namespace: "Sample.Protocol",
        framework: "SystemTextJson",
        roots: () => [{ name: "PointRoot", object: true, ast: Point.ast }],
      });
      const source = Arr.join(lines, "\n");

      expect(source).toContain("namespace Sample.Protocol");
      expect(source).toMatch(/public partial class \w+/u);
      expect(source).toContain("Label");
      expect(HashMap.size(names)).toBe(ONE_ROOT);
    }),
  );

  it.effect("fails with NotAnObject when a root marked as an object is not one", () =>
    Effect.gen(function* failsOnNonObject() {
      const error = yield* Effect.flip(
        csharpTypes({
          namespace: "Sample.Protocol",
          framework: "NewtonSoft",
          roots: () => [{ name: "KindRoot", object: true, ast: Kind.ast }],
        }),
      );

      expect(error).toStrictEqual(NotAnObject.make({ root: "KindRoot" }));
    }),
  );
});

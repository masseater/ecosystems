import { Array as Arr, Effect } from "effect";
import { expect, test } from "vite-plus/test";

const placeOrder = Effect.fn(function* placeOrder() {
  return yield* Effect.currentSpan;
});

const shipOrder = Effect.fn(function* shipOrder() {
  return yield* Effect.currentSpan;
});

test("a named generator given to Effect.fn becomes a span named after it, at the place that defines it rather than the caller", () =>
  Effect.runPromise(
    Effect.gen(function* namesSpansAfterFunctions() {
      const shipped = yield* shipOrder();
      const placed = yield* placeOrder();
      const [placedLine, shippedLine] = Arr.map([placed, shipped], (span) =>
        Number(span.attributes.get("code.line.number")),
      );

      expect([placed.name, shipped.name]).toStrictEqual(["placeOrder", "shipOrder"]);
      expect(placed.attributes.get("code.file.path")).toBe(import.meta.filename);
      expect(shippedLine).toBeGreaterThan(placedLine ?? Number.POSITIVE_INFINITY);
    }),
  ));

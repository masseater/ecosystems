import { Effect, Ref } from "effect";
import { expect, test } from "vite-plus/test";

import { recordedFlow } from "./recorded-flow.ts";

const measureInTurn = (
  codes: readonly [string, ...string[]],
): Effect.Effect<{ readonly kept: string; readonly unused: readonly string[] }> =>
  Effect.gen(function* measured() {
    const remaining = yield* Ref.make<readonly string[]>(codes);
    const measure = remaining.pipe(
      Ref.modify(([code = "NO_ERROR", ...unused]) => [code, unused]),
      Effect.map((code) => ({
        code,
        result: { steps: [{ lhr: { runtimeError: { code, message: code } } }] },
      })),
    );
    const { code: kept } = yield* recordedFlow(measure);
    const unused = yield* Ref.get(remaining);
    return { kept, unused };
  });

test("a flow that Lighthouse failed to record is measured again", () =>
  Effect.gen(function* again() {
    const outcome = yield* measureInTurn(["NO_NAVSTART", "NO_ERROR", "NO_ERROR"]);

    expect(outcome).toStrictEqual({ kept: "NO_ERROR", unused: ["NO_ERROR"] });
  }).pipe(Effect.runPromise));

test("a flow that Lighthouse never records keeps its error after two more tries", () =>
  Effect.gen(function* never() {
    const outcome = yield* measureInTurn(["NO_NAVSTART", "NO_NAVSTART", "NO_NAVSTART", "NO_ERROR"]);

    expect(outcome).toStrictEqual({ kept: "NO_NAVSTART", unused: ["NO_ERROR"] });
  }).pipe(Effect.runPromise));

test("a page that failed to load once keeps its error without another try", () =>
  Effect.gen(function* page() {
    const outcome = yield* measureInTurn(["ERRORED_DOCUMENT_REQUEST", "NO_ERROR"]);

    expect(outcome).toStrictEqual({ kept: "ERRORED_DOCUMENT_REQUEST", unused: ["NO_ERROR"] });
  }).pipe(Effect.runPromise));

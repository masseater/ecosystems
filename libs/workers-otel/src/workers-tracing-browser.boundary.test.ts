import { Array as Arr, Effect, pipe } from "effect";
import { build } from "vite-plus";
import { expect, test } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser.entries */
const BROWSER_ENTRIES = pipe(
  [
    import.meta.resolve("./workers-tracing-effect-tracing-plain.ts"),
    import.meta.resolve("./workers-tracing-tanstack-start-plain.ts"),
  ],
  Arr.map((url) => new URL(url).pathname),
);

/** @hime5 workers-otel.test.workers-tracing-browser.bundle */
const bundle = Effect.promise(() =>
  build({
    configFile: false,
    logLevel: "silent",
    build: { write: false, minify: false, rolldownOptions: { input: BROWSER_ENTRIES } },
  }),
);

test("the browser entries bundle without a module that only Workers have", () =>
  Effect.gen(function* bundled() {
    const output = yield* bundle;

    expect(output).toHaveProperty("output");
  }).pipe(Effect.runPromise));

import { Effect, Option, pipe } from "effect";
import { build } from "vite-plus";
import { expect, test } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser.entry */
const BROWSER_ENTRY = "virtual:workers-tracing-browser";

/** @hime5 workers-otel.test.workers-tracing-browser.source */
const SOURCE = `export { run } from "@r_masseater/workers-otel/workers-tracing/effect";
export { requestSpan } from "@r_masseater/workers-otel/workers-tracing/tanstack-start";`;

const sourceOf = (id: string): string | null =>
  pipe(
    Option.liftPredicate(id, (requested) => requested === BROWSER_ENTRY),
    Option.map(() => SOURCE),
    Option.getOrNull,
  );

const resolvedId = (id: string): string | null =>
  Option.getOrNull(Option.liftPredicate(id, (requested) => requested === BROWSER_ENTRY));

/** @hime5 workers-otel.test.workers-tracing-browser.bundle */
const bundle = Effect.promise(() =>
  build({
    configFile: false,
    logLevel: "silent",
    plugins: [{ name: "workers-tracing-browser-entry", resolveId: resolvedId, load: sourceOf }],
    build: { write: false, minify: false, rolldownOptions: { input: BROWSER_ENTRY } },
  }),
);

test("the browser entries bundle without a module that only Workers have", () =>
  Effect.gen(function* bundled() {
    const output = yield* bundle;

    expect(output).toHaveProperty("output");
  }).pipe(Effect.runPromise));

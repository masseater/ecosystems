import { layer as nodeServicesLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, Predicate, Record as Rec, pipe } from "effect";
import { expect } from "vite-plus/test";

import { readSection } from "./cli.ts";

/** Error the sample source produces when its config cannot be loaded. */
interface Failed {
  readonly message: string;
}

/**
 * Sample linter source that reads a sample key from the config, falling back to missing.
 * @hime5 lint-host.test.cli.sample-source
 */
const source = {
  name: "sample",
  version: "0.0.0",
  description: "Reads the sample section",
  section: (config: unknown): string =>
    pipe(
      Option.liftPredicate(config, Predicate.hasProperty("sample")),
      Option.map((value) => value.sample),
      Option.filter(Predicate.isString),
      Option.getOrElse(() => "missing"),
    ),
  failWith: (message: string) => (): Failed => ({ message }),
};

/** Writes config files into a temporary directory and reads the sample section from it. */
const sectionIn = Effect.fn("sectionIn")(function* sectionIn(
  files: Readonly<Record<string, string>>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "lint-host-" });
  yield* Effect.forEach(
    Rec.toEntries(files),
    ([name, text]) => fileSystem.writeFileString(path.join(root, name), text),
    { concurrency: 1, discard: true },
  );
  return yield* readSection(source, root);
});

/**
 * Checks that the section is read from vite.config.ts.
 * @hime5 lint-host.test.cli.reads-typescript
 */
const readsTypeScript = Effect.gen(function* readsTypeScript() {
  const section = yield* sectionIn({
    "vite.config.ts": "export default { sample: 'ts' };\n",
  });

  expect(section).toBe("ts");
}).pipe(Effect.scoped);

/**
 * Checks that vite.config.mjs is read when there is no TypeScript config.
 * @hime5 lint-host.test.cli.reads-javascript
 */
const readsJavaScript = Effect.gen(function* readsJavaScript() {
  const section = yield* sectionIn({ "vite.config.mjs": "export default { sample: 'mjs' };\n" });

  expect(section).toBe("mjs");
}).pipe(Effect.scoped);

/**
 * Checks that vite.config.ts wins when a JavaScript config also exists.
 * @hime5 lint-host.test.cli.prefers-typescript
 */
const prefersTypeScript = Effect.gen(function* prefersTypeScript() {
  const section = yield* sectionIn({
    "vite.config.ts": "export default { sample: 'ts' };\n",
    "vite.config.js": "export default { sample: 'js' };\n",
  });

  expect(section).toBe("ts");
}).pipe(Effect.scoped);

/**
 * Checks that a directory without a config hands an empty config to the section reader.
 * @hime5 lint-host.test.cli.passes-empty-config
 */
const passesEmptyConfig = Effect.gen(function* passesEmptyConfig() {
  const section = yield* sectionIn({});

  expect(section).toBe("missing");
}).pipe(Effect.scoped);

/**
 * Checks that a config that fails to load produces the source's error naming the file.
 * @hime5 lint-host.test.cli.fails-on-broken-config
 */
const failsOnBrokenConfig = Effect.gen(function* failsOnBrokenConfig() {
  const { message } = yield* Effect.flip(sectionIn({ "vite.config.ts": "export default {;\n" }));

  expect(message).toMatch(/^could not load .*vite\.config\.ts$/u);
}).pipe(Effect.scoped);

layer(nodeServicesLayer)("readSection", (it) => {
  it.effect("reads its section from vite.config.ts", () => readsTypeScript);

  it.effect("reads vite.config.mjs without a TypeScript config", () => readsJavaScript);

  it.effect("prefers vite.config.ts over JavaScript configs", () => prefersTypeScript);

  it.effect("hands an empty config to the section without a file", () => passesEmptyConfig);

  it.effect("fails through failWith when the config cannot load", () => failsOnBrokenConfig);
});

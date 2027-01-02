import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { toJson } from "@r_masseater/quinvaro";
import { Array as Arr, Effect, FileSystem, Path, Record as Rec, String as Str, pipe } from "effect";
import { build, parse } from "vite-plus";

import { defineFormat } from "./define-format.ts";

type Reading = Effect.Success<ReturnType<Parameters<typeof defineFormat>[0]["read"]>>;
type Part = Extract<Reading, { code: string }>["declaration"][number];

/** @hime5 content-modules.test.import-custom-format.source */
const SOURCE = 'say"hi=hello\nplain=two';

/** @hime5 content-modules.test.import-custom-format.broken */
const BROKEN = "a=one\nbroken\n";

/** @hime5 content-modules.test.import-custom-format.entry */
type Entry = Readonly<{ key: string; value: string; start: number }>;

/** @hime5 content-modules.test.import-custom-format.line-break */
const LINE_BREAK = "\n";

/** @hime5 content-modules.test.import-custom-format.content-start */
const CONTENT_START = 0;

const entryAt = (start: number, line: string): readonly [number, Entry] => {
  const [key, value = ""] = Str.split("=")(line);
  return [start + Str.length(line + LINE_BREAK), { key, value, start }];
};

const entriesOf = (content: string): readonly Entry[] =>
  pipe(
    Str.split(LINE_BREAK)(content),
    Arr.mapAccum(CONTENT_START, entryAt),
    ([, entries]) => entries,
    Arr.filter(({ key }) => Str.isNonEmpty(key)),
  );

const formatOf = (keyParts: (entry: Entry) => readonly Part[]): ReturnType<typeof defineFormat> =>
  defineFormat({
    name: "kv",
    extension: ".kv",
    unreadable: "export {};\n",
    read: ({ content }) => {
      const entries = entriesOf(content);
      const issues = pipe(
        entries,
        Arr.filter(({ value }) => Str.isEmpty(value)),
        Arr.map(({ key, start }) => ({
          start,
          end: start + key.length,
          message: "expected key=value",
        })),
      );
      if (Arr.isReadonlyArrayNonEmpty(issues)) {
        return Effect.succeed({ issues });
      }
      const values = Rec.fromIterableWith(entries, ({ key, value }) => [key, value]);
      const properties = pipe(
        entries,
        Arr.flatMap((entry) =>
          pipe(keyParts(entry), Arr.prepend("  readonly "), Arr.append(": string;\n")),
        ),
      );
      return Effect.succeed({
        code: `export default ${toJson(values)};\n`,
        declaration: ["declare const kv: {\n", ...properties, "};\nexport default kv;\n"],
      });
    },
  });

/** @hime5 content-modules.test.import-custom-format.solutions */
const KV_SOLUTIONS = {
  correct: formatOf(({ key, start }) => [{ name: key, start, end: start + key.length }]),
  quotesByHand: formatOf(({ key, start }) => ['"', { start, end: start + key.length }, '"']),
};

const built = Effect.fn(function* built(
  format: ReturnType<typeof defineFormat>,
  source: string,
  declarationPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath);
  yield* fs.writeFileString(path.join(root, source), SOURCE);
  yield* fs.writeFileString(path.join(root, "entry.js"), `export { default } from "./${source}";`);
  yield* Effect.promise(() =>
    build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [format.vite()],
      build: { lib: { entry: "entry.js", formats: ["es"], fileName: "entry" }, minify: false },
    }),
  );
  const [declaration, files] = yield* Effect.all(
    [fs.readFileString(path.join(root, declarationPath)), fs.readDirectory(root)],
    { concurrency: 1 },
  );
  const module = yield* path.toFileUrl(path.join(root, "dist", "entry.mjs"));
  const [values, { errors }] = yield* Effect.promise(
    (): Promise<readonly [unknown, { readonly errors: readonly unknown[] }]> =>
      Promise.all([import(module.href), parse(declarationPath, declaration)]),
  );
  return { declaration, values, errors, files };
}, Effect.scoped);

/** @hime5 content-modules.test.import-custom-format.uppercase */
const uppercase = Effect.gen(function* uppercase() {
  const { declaration, values, errors, files } = yield* built(
    KV_SOLUTIONS.correct,
    "sample.KV",
    "sample.d.KV.ts",
  );
  const declarationFiles = pipe(
    files,
    Arr.filter((name) => Str.endsWith(".ts")(name)),
  );

  expect(values).toMatchObject({ default: { 'say"hi': "hello", plain: "two" } });
  expect(declaration).toBe(
    'declare const kv: {\n  readonly "say\\"hi": string;\n  readonly "plain": string;\n};\nexport default kv;\n',
  );
  expect(errors).toStrictEqual([]);
  expect(declarationFiles).toStrictEqual(["sample.d.KV.ts"]);
});

layer(nodeServices)("skill task: import-custom-format", (it) => {
  it.effect("the correct format gives the values and a declaration that names every key", () =>
    Effect.gen(function* correct() {
      const { declaration, values, errors } = yield* built(
        KV_SOLUTIONS.correct,
        "sample.kv",
        "sample.d.kv.ts",
      );

      expect(values).toMatchObject({ default: { 'say"hi': "hello", plain: "two" } });
      expect(declaration).toContain(String.raw`readonly "say\"hi": string;`);
      expect(declaration).toContain('readonly "plain": string;');
      expect(errors).toStrictEqual([]);
    }),
  );

  it.effect("a line without a value is reported at its place", () =>
    Effect.gen(function* broken() {
      const output = yield* Effect.promise(() =>
        KV_SOLUTIONS.correct.transform({
          fileName: "/broken.kv",
          content: BROKEN,
          positionEncoding: "utf-16",
        }),
      );

      expect(output.diagnostics).toMatchObject([{ start: 6, length: 6 }]);
    }),
  );

  it.effect("quotes by hand leave a declaration that does not parse", () =>
    Effect.gen(function* quotesByHand() {
      const { errors } = yield* built(KV_SOLUTIONS.quotesByHand, "sample.kv", "sample.d.kv.ts");

      expect(errors).not.toStrictEqual([]);
    }),
  );

  it.effect("keeps the case of the source extension in the declaration name", () => uppercase);
});

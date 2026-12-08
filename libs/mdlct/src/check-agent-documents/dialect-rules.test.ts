import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { lint } from "@r_masseater/y8";
import type { Y8Config } from "@r_masseater/y8";
import { recommended } from "@r_masseater/y8/presets";
import { Array as Arr, Effect, FileSystem, Order, Path, Schema, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { mdlct } from "./mdlct-preset.ts";

/**
 * Directory of sample skill folders, each with the findings it should produce.
 * @hime5 mdlct.test.dialect-rules.fixtures
 */
const FIXTURES = new URL("../../fixtures", import.meta.url).pathname;

/**
 * File in each fixture that lists its expected findings.
 * @hime5 mdlct.test.dialect-rules.expected
 */
const EXPECTED = "expected.json";

/** Tells whether a fixture file is Markdown and so gets linted. */
const isMarkdown = Str.endsWith(".md");

/**
 * Lint configuration of the recommended preset with the mdlct rules, without a cache.
 * @hime5 mdlct.test.dialect-rules.config
 */
const CONFIG: Y8Config = { extends: [recommended(), mdlct()], cache: false };

/**
 * Rules whose findings the fixtures compare, leaving out other presets.
 * @hime5 mdlct.test.dialect-rules.shown
 */
const SHOWN = /^(?:mdlct\/|docs\/link-target-exists$)/u;

/** One finding as the fixtures write it: rule, file and line. */
const Reported = Schema.Struct({ rule: Schema.String, file: Schema.String, line: Schema.Finite });

/** Reads the JSON list of findings a fixture expects. */
const Expected = Reported.pipe(Schema.Array, Schema.fromJsonString);

/** Sorts findings by file and then by line. */
const byPlace = Order.combine(
  Order.mapInput(Order.String, (reported: typeof Reported.Type) => reported.file),
  Order.mapInput(Order.Number, (reported: typeof Reported.Type) => reported.line),
);

/** Copies a fixture to a scratch folder and reads its files and expected findings. */
const copyFixture = Effect.fn("copyFixture")(function* copyFixture(name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* fs.copy(path.join(FIXTURES, name), root);
  const listed = yield* fs.readDirectory(root, { recursive: true });
  const files = pipe(
    listed,
    Arr.map((file) => Str.replaceAll(path.sep, "/")(file)),
    Arr.filter((file) => file !== EXPECTED),
  );
  const text = yield* fs.readFileString(path.join(root, EXPECTED));
  const expected = yield* Schema.decodeEffect(Expected)(text);
  return { root, files, expected };
});

/** Lints a fixture and checks the dialect findings match the ones it expects. */
const reportsExpected = Effect.fn("reportsExpected")(function* reportsExpected(name: string) {
  const { root, files, expected } = yield* copyFixture(name);
  const diagnostics = yield* lint({
    root,
    files: pipe(files, Arr.filter(isMarkdown)),
    projectFiles: files,
    config: CONFIG,
  });
  const reported = pipe(
    diagnostics,
    Arr.filter(({ rule }) => SHOWN.test(rule)),
    Arr.map(({ rule, path: file, line }) => ({ rule, file, line })),
    Arr.sortWith((each) => each, byPlace),
  );

  expect(reported).toStrictEqual(expected);
}, Effect.scoped);

layer(nodeServices)("the mdlct dialect", (it) => {
  it.effect("reports nothing for skills that follow the dialect", () => reportsExpected("valid"));

  it.effect("reports frontmatter outside the dialect", () => reportsExpected("frontmatter"));

  it.effect("reports skill references outside the dialect", () => reportsExpected("references"));

  it.effect("reports misspelled and empty sections", () => reportsExpected("headings"));

  it.effect("reports links that are broken or not pinned", () => reportsExpected("links"));

  it.effect("reports the frontmatter and sections of the documents a skill bundles", () =>
    reportsExpected("documents"),
  );

  it.effect("keeps the references of a published package free of frontmatter", () =>
    reportsExpected("published"),
  );
});

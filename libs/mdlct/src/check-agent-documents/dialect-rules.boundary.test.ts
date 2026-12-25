import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { checkRepository } from "@r_masseater/y8";
import { recommended } from "@r_masseater/y8-rules";
import { Array as Arr, Effect, FileSystem, Option, Order, Path, Schema, pipe } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { expect } from "vite-plus/test";

import { mdlct } from "./mdlct-preset.ts";

/** @hime5 mdlct.test.dialect-rules.fixtures */
const FIXTURES = new URL("../../fixtures", import.meta.url).pathname;

/** @hime5 mdlct.test.dialect-rules.expected */
const EXPECTED = "expected.json";

/** @hime5 mdlct.test.dialect-rules.config */
const CONFIG: ReturnType<typeof mdlct> = { extends: [recommended(), mdlct()] };

/** @hime5 mdlct.test.dialect-rules.shown */
const SHOWN = /^(?:mdlct\/|docs\/link-target-exists$|skill-md\/script-commands-outside-skill-md$)/u;

/** @hime5 mdlct.test.dialect-rules.reported-schema */
const Reported = Schema.Struct({ rule: Schema.String, file: Schema.String, line: Schema.Finite });

/** @hime5 mdlct.test.dialect-rules.expected-schema */
const Expected = Reported.pipe(Schema.Array, Schema.fromJsonString);

const byPlace = Order.combine(
  Order.mapInput(Order.String, (reported: typeof Reported.Type) => reported.file),
  Order.mapInput(Order.Number, (reported: typeof Reported.Type) => reported.line),
);

const copyFixture = Effect.fn(function* copyFixture(name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* fs.copy(path.join(FIXTURES, name), root);
  const text = yield* fs.readFileString(path.join(root, EXPECTED));
  yield* fs.remove(path.join(root, EXPECTED));
  const expected = yield* Schema.decodeEffect(Expected)(text);
  return { root, expected };
});

const reportsExpected = Effect.fn(function* reportsExpected(name: string) {
  const { root, expected } = yield* copyFixture(name);
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* spawner.exitCode(ChildProcess.make("git", ["init", "-q"], { cwd: root }));
  const { findings } = yield* checkRepository({
    key: "y8",
    root,
    configFiles: [],
    settings: CONFIG,
    arguments: [],
  });
  const reported = pipe(
    findings,
    Arr.filter(({ rule }) => SHOWN.test(rule)),
    Arr.map(({ rule, file, line }) => ({
      rule,
      file,
      line: Option.getOrThrow(Option.fromUndefinedOr(line)),
    })),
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

  it.effect("reports commands of a skill's scripts outside SKILL.md", () =>
    reportsExpected("scripts"),
  );

  it.effect("reports the frontmatter and sections of the documents a skill bundles", () =>
    reportsExpected("documents"),
  );

  it.effect("keeps the references of a published package free of frontmatter", () =>
    reportsExpected("published"),
  );

  it.effect("judges a skill of a package that stands in a directory named skills", () =>
    reportsExpected("nested"),
  );
});

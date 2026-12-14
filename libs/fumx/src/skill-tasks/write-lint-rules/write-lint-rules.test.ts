import { NodeFileSystem } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { definePlugin, defineRule, format, lintSection, lintText } from "@r_masseater/fumx/lint";
import type { LintConfig, Plugin } from "@r_masseater/fumx/lint";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Option,
  Predicate,
  String as Str,
  pipe,
} from "effect";

import { AS_ERRORS, EXPECTED, NOTE_LINE, RAISED } from "./write-lint-rules.test.fixture.ts";

/** @hime5 fumx.test.skill-tasks.write-lint-rules.here */
const HERE = new URL("../../../tests/skills/write-lint-rules/", import.meta.url).pathname;

/** @hime5 fumx.test.skill-tasks.write-lint-rules.output */
const OUTPUT = Config.option(Config.String("FUMX_TASK_OUTPUT"));

/** @hime5 fumx.test.skill-tasks.write-lint-rules.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.skill-tasks.write-lint-rules.rule-id */
const RULE_ID = "local/bass-ceiling";

/** @hime5 fumx.test.skill-tasks.write-lint-rules.c3 */
const C3 = 48;

/** @hime5 fumx.test.skill-tasks.write-lint-rules.position-words */
const POSITION_WORDS = 3;

/** @hime5 fumx.test.skill-tasks.write-lint-rules.raised-max */
const RAISED_MAX = 50;

const maxOf = (options: Readonly<Record<string, unknown>>): number =>
  pipe(
    Option.fromNullishOr(options["max"]),
    Option.filter(Predicate.isNumber),
    Option.getOrElse(() => C3),
  );

/** @hime5 fumx.test.skill-tasks.write-lint-rules.expected-plugin */
const expectedPlugin: Plugin = definePlugin({
  rules: {
    "bass-ceiling": defineRule({
      meta: { description: "The bass stays at or below a pitch" },
      check: (context) => {
        for (const sounding of context.soundings) {
          const isBass = Option.exists(sounding.role, (role) => role === "bass");
          if (isBass && sounding.midi > maxOf(context.options)) {
            context.report({
              line: sounding.line,
              column: sounding.column,
              message: `${sounding.spelling} in ${sounding.track} is above the bass ceiling`,
            });
          }
        }
      },
    }),
  },
});

/** @hime5 fumx.test.skill-tasks.write-lint-rules.note-line-plugin */
const noteLinePlugin: Plugin = definePlugin({
  rules: {
    "bass-ceiling": defineRule({
      meta: { description: "The bass stays at or below a pitch" },
      check: (context) => {
        for (const note of context.song.notes) {
          const track = pipe(
            context.song.tracks,
            Arr.findFirst((candidate) => candidate.name === note.track),
          );
          const isBass = pipe(
            track,
            Option.flatMap((found) => found.role),
            Option.exists((role) => role === "bass"),
          );
          if (isBass && note.midi > maxOf(context.options)) {
            context.report({ line: note.line, message: `${note.spelling} is too high` });
          }
        }
      },
    }),
  },
});

const configWith = (plugin: Plugin, rules: LintConfig["rules"]): unknown => ({
  fumx: { lint: { plugins: { local: plugin }, rules } },
});

/** @hime5 fumx.test.skill-tasks.write-lint-rules.expected-config */
const EXPECTED_CONFIG = configWith(expectedPlugin, { [RULE_ID]: "warn" });

const positionsIn = Effect.fn("positionsIn")(function* positionsIn(
  config: LintConfig,
  text: string,
) {
  const found = yield* lintText({ path: PATH, text, config });
  return pipe(
    found,
    Arr.filter((diagnostic) => diagnostic.rule === RULE_ID),
    Arr.map(format),
    Arr.map((line) => pipe(Str.split(line, " "), Arr.take(POSITION_WORDS), Arr.join(" "))),
  );
});

const grade = Effect.fn("grade")(function* grade(config: unknown, text: string) {
  const section = lintSection(config);
  return {
    configured: yield* positionsIn(section, text),
    raised: yield* positionsIn(
      { extends: [section], rules: { [RULE_ID]: ["warn", { max: RAISED_MAX }] } },
      text,
    ),
  };
});

/** @hime5 fumx.test.skill-tasks.write-lint-rules.passing */
const PASSING = { configured: EXPECTED, raised: RAISED };

const defaultExport = (loaded: unknown): unknown =>
  pipe(
    Option.liftPredicate(loaded, (module) => Predicate.hasProperty(module, "default")),
    Option.map((module) => module.default),
    Option.getOrElse((): unknown => ({})),
  );

const songIn = Effect.fn("songIn")(function* songIn(directory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${directory}/song.fumx`);
});

layer(NodeFileSystem.layer)("skill task: write-lint-rules", (it) => {
  it.effect("accepts a rule over soundings registered as a warning", () =>
    Effect.gen(function* correct() {
      const text = yield* songIn(`${HERE}start`);

      const graded = yield* grade(EXPECTED_CONFIG, text);

      expect(graded).toStrictEqual(PASSING);
    }),
  );

  it.effect("rejects a rule that reports at note.line", () =>
    Effect.gen(function* noteLine() {
      const text = yield* songIn(`${HERE}start`);
      const graded = yield* grade(configWith(noteLinePlugin, { [RULE_ID]: "warn" }), text);

      expect(graded).not.toStrictEqual(PASSING);
      expect(graded.configured).toContain(NOTE_LINE);
    }),
  );

  it.effect("rejects a plugin registered without a severity", () =>
    Effect.gen(function* noSeverity() {
      const text = yield* songIn(`${HERE}start`);
      const graded = yield* grade(configWith(expectedPlugin, {}), text);

      expect(graded.configured).toStrictEqual(AS_ERRORS);
    }),
  );

  it.effect("grades the config under FUMX_TASK_OUTPUT when it is set", () =>
    Effect.gen(function* output() {
      const directory = yield* OUTPUT;
      const text = yield* songIn(`${HERE}start`);
      for (const found of Option.toArray(directory)) {
        const loaded = yield* Effect.promise(
          (): Promise<unknown> => import(`${found}/vite.config.ts`),
        );
        const graded = yield* grade(defaultExport(loaded), text);

        expect(graded).toStrictEqual(PASSING);
      }
    }),
  );
});

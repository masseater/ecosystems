import { NodeFileSystem } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { readSong } from "@r_masseater/fumx";
import { format, lintSection, lintText } from "@r_masseater/fumx/lint";
import type { RuleEntry } from "@r_masseater/fumx/lint";
import { recommended } from "@r_masseater/fumx/presets";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { EXPECTED, NOTES, OUT_OF_KEY, PLUGINS } from "./lint-songs.test.fixture.ts";

/** @hime5 fumx.test.skill-tasks.lint-songs.here */
const HERE = new URL("../../../tests/skills/lint-songs/", import.meta.url).pathname;

/** @hime5 fumx.test.skill-tasks.lint-songs.output */
const OUTPUT = Config.option(Config.String("FUMX_TASK_OUTPUT"));

/** @hime5 fumx.test.skill-tasks.lint-songs.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.skill-tasks.lint-songs.position-words */
const POSITION_WORDS = 1;

/** @hime5 fumx.test.skill-tasks.lint-songs.kept-by-unnamed */
const KEPT_BY_UNNAMED = 1;

/** @hime5 fumx.test.skill-tasks.lint-songs.expected-config */
const EXPECTED_CONFIG = {
  fumx: {
    lint: {
      extends: [recommended({ ranges: { vox: ["A3", "E5"] } })],
      rules: { "harmony/voice-jump": "off" },
    },
  },
} as const;

const withoutPosition = (line: string): string =>
  pipe(Str.split(line, " "), Arr.drop(POSITION_WORDS), Arr.join(" "));

const notesOf = Effect.fn("notesOf")(function* notesOf(text: string) {
  const source = yield* readSong({ path: PATH, read: () => Effect.succeed(text) });
  if (source.status === "invalid") {
    return [];
  }
  return pipe(
    source.song.notes,
    Arr.map((note) => `${note.track} ${note.spelling}`),
  );
});

const isOff = (entry: RuleEntry): boolean =>
  entry === "off" ||
  (Arr.isArray(entry) && Option.exists(Arr.head(entry), (severity) => severity === "off"));

const voiceJumpOff = (config: unknown): boolean =>
  pipe(
    Option.fromNullishOr(lintSection(config).rules),
    Option.flatMap(Rec.get("harmony/voice-jump")),
    Option.exists(isOff),
  );

const grade = Effect.fn("grade")(function* grade(config: unknown, text: string) {
  const section = lintSection(config);
  const found = yield* lintText({ path: PATH, text, config: section });
  return {
    findings: pipe(found, Arr.map(format), Arr.map(withoutPosition)),
    notes: yield* notesOf(text),
    plugins: Arr.sort(Rec.keys(section.plugins ?? {}), Str.Order),
    voiceJumpOff: voiceJumpOff(config),
    reason: Str.includes(" -- ")(text),
  };
});

/** @hime5 fumx.test.skill-tasks.lint-songs.passing */
const PASSING = {
  findings: EXPECTED,
  notes: NOTES,
  plugins: PLUGINS,
  voiceJumpOff: true,
  reason: true,
};

const songIn = Effect.fn("songIn")(function* songIn(directory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${directory}/song.fumx`);
});

const defaultExport = (loaded: unknown): unknown =>
  pipe(
    Option.liftPredicate(loaded, (module) => Predicate.hasProperty(module, "default")),
    Option.map((module) => module.default),
    Option.getOrElse((): unknown => ({})),
  );

const outputConfig = Effect.fn("outputConfig")(function* outputConfig(directory: string) {
  const loaded = yield* Effect.promise(
    (): Promise<unknown> => import(`${directory}/vite.config.ts`),
  );
  return defaultExport(loaded);
});

const gradeIn = Effect.fn("gradeIn")(function* gradeIn(directory: string, config: unknown) {
  const text = yield* songIn(directory);
  return yield* grade(config, text);
});

layer(NodeFileSystem.layer)("skill task: lint-songs", (it) => {
  it.effect("accepts the expected config and song", () =>
    Effect.gen(function* correct() {
      const graded = yield* gradeIn(`${HERE}correct`, EXPECTED_CONFIG);

      expect(graded).toStrictEqual(PASSING);
    }),
  );

  it.effect("rejects fumx-ignore on the line above the note", () =>
    Effect.gen(function* lineAbove() {
      const graded = yield* gradeIn(`${HERE}wrong-line-above`, EXPECTED_CONFIG);

      expect(graded).not.toStrictEqual(PASSING);
      expect(graded.findings).toContain(OUT_OF_KEY);
    }),
  );

  it.effect("rejects fumx-ignore without rule names", () =>
    Effect.gen(function* unnamed() {
      const graded = yield* gradeIn(`${HERE}wrong-unnamed`, EXPECTED_CONFIG);

      expect(graded).not.toStrictEqual(PASSING);
      expect(graded.findings).toStrictEqual(Arr.take(EXPECTED, KEPT_BY_UNNAMED));
    }),
  );

  it.effect("rejects the starting song without a config", () =>
    Effect.gen(function* starting() {
      const graded = yield* gradeIn(`${HERE}start`, {});

      expect(graded).not.toStrictEqual(PASSING);
    }),
  );

  it.effect("grades the config and song under FUMX_TASK_OUTPUT when it is set", () =>
    Effect.gen(function* output() {
      const directory = yield* OUTPUT;
      for (const found of Option.toArray(directory)) {
        const config = yield* outputConfig(found);
        const text = yield* songIn(found);

        const graded = yield* grade(config, text);

        expect(graded).toStrictEqual(PASSING);
      }
    }),
  );
});

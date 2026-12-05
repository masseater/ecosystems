import manifest from "@r_masseater/i68/package.json" with { type: "json" };
import { cacheRootEffect } from "@r_masseater/masseater-utils/cache";
import { runMain } from "@r_masseater/masseater-utils/node-main";
import { alsToFumx } from "@r_masseater/song-format/convert-als";
import { Console, Effect, FileSystem, Path, Schema, String as Str } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import {
  BACH_TABLE,
  DEFAULT_LIMITS,
  StyleTableSchema,
  habitsOf,
  styleSongFromText,
} from "./habits.ts";
import { genreFileOf } from "./presets/features/build-style-table/index.ts";

const INDENT = 2;

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: INDENT }));

const BACH = "bach";
const MIN_FILES = 1;

const decodeTable = Schema.decodeUnknownEffect(Schema.fromJsonString(StyleTableSchema));

const baselineOf = Effect.fn("baselineOf")(function* baselineOf(name: string) {
  if (name === BACH) {
    return BACH_TABLE;
  }
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cache = yield* cacheRootEffect(["i68", "chordonomicon"]);
  const text = yield* fileSystem.readFileString(path.join(cache, genreFileOf(name)));
  return yield* decodeTable(text);
});

const textOf = Effect.fn("textOf")(function* textOf(file: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  if (Str.endsWith(".als")(file)) {
    const bytes = yield* fileSystem.readFile(file);
    const fumx = yield* alsToFumx({ bytes, title: name });
    return fumx.text;
  }
  return yield* fileSystem.readFileString(file);
});

const styleSongOf = Effect.fn("styleSongOf")(function* styleSongOf(file: string) {
  const path = yield* Path.Path;
  const { name } = path.parse(file);
  const text = yield* textOf(file, name);
  return yield* styleSongFromText({ name, text });
});

const command = Command.make(
  "find-habits",
  {
    files: Argument.String("file").pipe(
      Argument.withDescription("Songs of one style, as .fumx or Ableton Live Sets (.als)"),
      Argument.atLeast(MIN_FILES),
    ),
    against: Flag.String("against").pipe(
      Flag.withDescription(
        "The baseline: bach, or a Chordonomicon genre table built by build-genre-tables (all, pop, rock, ...)",
      ),
      Flag.withDefault("all"),
    ),
    baseline: Flag.Finite("baseline").pipe(
      Flag.withDescription("Below which share of the baseline a change counts as unusual"),
      Flag.withDefault(DEFAULT_LIMITS.baseline),
    ),
  },
  ({ files, against, baseline }) =>
    Effect.gen(function* find() {
      const table = yield* baselineOf(against);
      const read = yield* Effect.forEach(files, (file) => styleSongOf(file), { concurrency: 1 });
      const habits = habitsOf({
        songs: read,
        baseline: table,
        limits: { ...DEFAULT_LIMITS, baseline },
      });
      const json = yield* encodeJson({ baseline: table.name, habits });
      yield* Console.log(json);
    }),
);

/** @internal */
export const runFindHabits = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("find-habits"));
};

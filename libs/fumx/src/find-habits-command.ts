import manifest from "@r_masseater/fumx/package.json" with { type: "json" };
import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import { runMain } from "@r_masseater/node-repo/node-main";
import { Console, Effect, FileSystem, Path, Schema, String as Str } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { alsToFumx } from "#/convert-als/index.ts";

import BACH_TABLE from "./presets/check-style/data/bach-chorales.json" with { type: "json" };
import {
  genreFileOf,
  DEFAULT_LIMITS,
  habitsOf,
  styleSongFromText,
  StyleTableSchema,
} from "./presets/index.ts";

/**
 * Spaces of indentation in the JSON the command prints.
 * @hime5 fumx.find-habits-command.indent
 */
const INDENT = 2;

/** Serializes the command's result as indented JSON. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: INDENT }));

/**
 * Baseline name that selects the bundled Bach chorale table instead of a cached genre table.
 * @hime5 fumx.find-habits-command.bach
 */
const BACH = "bach";

/**
 * Least number of songs the command needs to find habits in.
 * @hime5 fumx.find-habits-command.min-files
 */
const MIN_FILES = 1;

/** Parses a cached genre table from JSON text. */
const decodeTable = Schema.decodeUnknownEffect(Schema.fromJsonString(StyleTableSchema));

/**
 * Loads the baseline chord-change table: the bundled Bach one or a cached Chordonomicon genre
 * table.
 */
const baselineOf = Effect.fn("baselineOf")(function* baselineOf(name: string) {
  if (name === BACH) {
    return BACH_TABLE;
  }
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cache = yield* cacheRootEffect(["fumx", "chordonomicon"]);
  const text = yield* fileSystem.readFileString(path.join(cache, genreFileOf(name)));
  return yield* decodeTable(text);
});

/** Reads a song as fumx text, converting a Live Set first. */
const textOf = Effect.fn("textOf")(function* textOf(file: string, name: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  if (Str.endsWith(".als")(file)) {
    const bytes = yield* fileSystem.readFile(file);
    const fumx = yield* alsToFumx({ bytes, title: name });
    return fumx.text;
  }
  return yield* fileSystem.readFileString(file);
});

/** Reads one song file into the form the style analysis compares. */
const styleSongOf = Effect.fn("styleSongOf")(function* styleSongOf(file: string) {
  const path = yield* Path.Path;
  const { name } = path.parse(file);
  const text = yield* textOf(file, name);
  return yield* styleSongFromText({ name, text });
});

/**
 * CLI that reports which chord changes a set of songs uses far more than a baseline style does.
 * @hime5 fumx.find-habits-command.command
 */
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

/**
 * Runs the find-habits CLI as the program's entry point.
 * @internal
 */
export const runFindHabits = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("find-habits"));
};

import { runMain } from "@r_masseater/masseater-utils/node-main";
import manifest from "@r_masseater/song-format/package.json" with { type: "json" };
import { Array as Arr, Console, Effect, FileSystem, Path, Schema, pipe } from "effect";
import { Argument, Command } from "effect/cli";

import { AnalysisSchema, analyze } from "#/features/analyze-song/index.ts";
import { readSong } from "#/features/read-song/index.ts";

const INDENT = 2;

const encodeReport = Schema.encodeUnknownEffect(
  Schema.fromJsonString(AnalysisSchema, { space: INDENT }),
);

const taggedError = Schema.TaggedError;

class InvalidSong extends taggedError<InvalidSong, { readonly brand: unique symbol }>()(
  "InvalidSong",
  { message: Schema.String },
  { identifier: "InvalidSong" },
) {}

const command = Command.make(
  "song-report",
  {
    file: Argument.String("file").pipe(
      Argument.withDescription(
        "A .fumx file; reads the files it imports and prints the keys, chords and repeated bars read from its notes",
      ),
    ),
  },
  ({ file }) =>
    Effect.gen(function* report() {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const source = yield* readSong({
        path: path.resolve(file),
        read: (target) => fileSystem.readFileString(target),
      });
      if (source.status === "invalid") {
        const lines = pipe(
          source.issues,
          Arr.map(
            (issue) =>
              `${issue.path}:${String(issue.line)}:${String(issue.column)} ${issue.message}`,
          ),
        );
        return yield* InvalidSong.make({ message: Arr.join(lines, "\n") });
      }
      const encoded = yield* encodeReport(analyze(source.song));
      return yield* Console.log(encoded);
    }),
);

/** @internal */
export const runSongReport = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("song-report"));
};

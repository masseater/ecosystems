import { Array as Arr, Console, Effect, FileSystem, Path, Schema, pipe } from "effect";
import { Argument, Command } from "effect/cli";

import { AnalysisSchema, analyze } from "#/analyze-song/index.ts";
import { readSong } from "#/read-song/index.ts";

/**
 * Spaces of indentation in the JSON report.
 * @hime5 fumx.song-report-command.indent
 */
const INDENT = 2;

/** Serializes a song analysis as indented JSON. */
const encodeReport = Schema.encodeUnknownEffect(
  Schema.fromJsonString(AnalysisSchema, { space: INDENT }),
);

/**
 * Local alias of the tagged error constructor, so the error class can be declared without restating
 * the module path.
 */
const taggedError = Schema.TaggedError;

class InvalidSong extends taggedError<InvalidSong, { readonly brand: unique symbol }>()(
  "InvalidSong",
  { message: Schema.String },
  { identifier: "InvalidSong" },
) {}

/**
 * CLI subcommand that reads a fumx song with its imports and prints its keys, chords and repeated
 * bars, or the reading issues.
 * @internal
 * @hime5 fumx.song-report-command.report-command
 */
export const reportCommand = Command.make(
  "report",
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
).pipe(
  Command.withDescription(
    "Prints, as JSON, the keys, chords and repeated bars read from the notes of a .fumx song",
  ),
);

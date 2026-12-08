import { Console, Effect, FileSystem, Option, Path, Schema, String as Str } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { convertLiveSetFile } from "./als-to-fumx.ts";
import { convertMidiFile } from "./midi-to-fumx.ts";

/**
 * Spaces per nesting level in the printed JSON summary of a conversion, so the summary stays
 * readable in a terminal.
 * @hime5 fumx.convert-command.indent
 */
const INDENT = 2;

/**
 * Local alias of the Schema tagged error constructor, used to declare the command's mismatch
 * failure.
 */
const taggedError = Schema.TaggedError;

class Mismatch extends taggedError<Mismatch, { readonly brand: unique symbol }>()(
  "Mismatch",
  { message: Schema.String },
  { identifier: "Mismatch" },
) {}

/**
 * Turns a conversion summary into indented JSON text for printing after the .fumx file is written.
 */
const encodeSummary = Schema.encodeUnknownEffect(
  Schema.fromJsonString(Schema.Unknown, { space: INDENT }),
);

/** Bytes of an input song together with the title and output location its conversion needs. */
interface Source {
  readonly bytes: Uint8Array;
  readonly title: string;
  readonly path: string;
}

/**
 * File extension of an Ableton Live Set, which picks the Live Set converter instead of the MIDI
 * one.
 * @hime5 fumx.convert-command.live-set-extension
 */
const LIVE_SET = ".als";

/**
 * Picks the MIDI or Live Set converter by the input's extension and reports which kind of song was
 * read.
 */
const convertSource = Effect.fn("convertSource")(function* convertSource(
  input: string,
  source: Source,
) {
  if (Str.endsWith(LIVE_SET)(Str.toLowerCase(input))) {
    return { converted: yield* convertLiveSetFile(source), from: "Live Set" };
  }
  return { converted: yield* convertMidiFile(source), from: "MIDI file" };
});

/**
 * Reads a song from disk, converts it, writes the .fumx next to it or at the given place, and
 * returns the round-trip summary.
 */
const convertFile = Effect.fn("convertFile")(function* convertFile(
  file: string,
  out: Option.Option<string>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const input = path.resolve(file);
  const parsed = path.parse(input);
  const target = Option.match(out, {
    onNone: () => path.join(parsed.dir, `${parsed.name}.fumx`),
    onSome: (given) => path.resolve(given),
  });
  const bytes = yield* fileSystem.readFile(input);
  const { converted, from } = yield* convertSource(input, {
    bytes,
    title: parsed.name,
    path: target,
  });
  yield* fileSystem.writeFileString(target, converted.text);
  return {
    from,
    summary: {
      output: target,
      comparison: converted.comparison,
      adjustments: converted.adjustments,
    },
  };
});

/**
 * The `convert` subcommand: writes a MIDI file or Live Set as .fumx and fails when reading it back
 * loses any event.
 * @internal
 * @hime5 fumx.convert-command.command
 */
export const convertCommand = Command.make(
  "convert",
  {
    file: Argument.String("file").pipe(
      Argument.withDescription(
        "A Standard MIDI File (.mid) or an Ableton Live Set (.als); writes it as .fumx, reads it back and fails if any event differs",
      ),
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription(
        "Where to write the .fumx file; defaults to the input's name with .fumx",
      ),
      Flag.optional,
    ),
  },
  ({ file, out }) =>
    convertFile(file, out).pipe(
      Effect.tap(({ summary }) => Effect.flatMap(encodeSummary(summary), Console.log)),
      Effect.filterOrFail(
        ({ summary }) => summary.comparison.matches,
        ({ from }) =>
          Mismatch.make({
            message: `The written .fumx does not reproduce every event of the ${from}`,
          }),
      ),
      Effect.asVoid,
    ),
).pipe(
  Command.withDescription(
    "Converts a MIDI file or an Ableton Live Set to .fumx and checks the result against the original",
  ),
);

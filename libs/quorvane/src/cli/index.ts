import { runMain } from "@r_masseater/node-repo/node-main";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Option,
  Record as Rec,
  Schema,
  pipe,
} from "effect";
import { Argument, Command } from "effect/cli";

import { checkDraft, formatDiagnostic } from "#/draft/index.ts";
import { guideOf } from "#/language/index.ts";
import type { Language } from "#/language/index.ts";

const taggedError = Schema.TaggedError;

class DraftError extends taggedError<DraftError, { readonly brand: unique symbol }>()(
  "DraftError",
  { message: Schema.String },
) {}

const loadDraft = Effect.fn(function* loadDraft<Root>(language: Language<Root>, file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const source = yield* fileSystem.readFileString(file);
  const checked = yield* checkDraft(language, source, file);
  if (Option.isNone(checked.value)) {
    const lines = pipe(
      checked.diagnostics,
      Arr.map((found) => formatDiagnostic(file, found)),
    );
    return yield* DraftError.make({ message: pipe(lines, Arr.join("\n")) });
  }
  return checked.value.value;
});

export const runLanguageCli = <Root>(language: Language<Root>, version: string): void => {
  const file = Argument.String("file").pipe(Argument.withDescription("The draft to read"));
  const check = Command.make("check", { file }, (input) =>
    loadDraft(language, input.file).pipe(Effect.andThen(Console.log("no problems"))),
  ).pipe(Command.withDescription("Reports every problem of a draft with its line and column"));
  const render = Command.make(
    "render",
    { output: Argument.Literals("output", Rec.keys(language.outputs)), file },
    Effect.fn(function* writeOutput(input) {
      const root = yield* loadDraft(language, input.file);
      const fileSystem = yield* FileSystem.FileSystem;
      const target = `${input.file}.${input.output}`;
      const text = pipe(
        Rec.get(language.outputs, input.output),
        Option.map((output) => output(root)),
        Option.getOrElse(() => ""),
      );
      yield* fileSystem.writeFileString(target, text);
      yield* Console.log(target);
    }),
  ).pipe(Command.withDescription("Checks a draft and writes one of its outputs next to it"));
  const guide = Command.make("guide", {}, () =>
    guideOf(language).pipe(Effect.flatMap(Console.log)),
  ).pipe(Command.withDescription("Prints how to write a draft"));
  Command.make(language.name).pipe(
    Command.withSubcommands([check, render, guide]),
    Command.run({ version }),
    runMain(language.name),
  );
};

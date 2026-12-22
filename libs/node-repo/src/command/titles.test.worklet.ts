import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Option,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { start } from "#/command/index.ts";
import { reportFindings } from "#/findings/index.ts";

type Findings = Parameters<typeof reportFindings>[0]["findings"];

const taggedError = Schema.TaggedError;

class FileUnreadable extends taggedError<FileUnreadable, { readonly brand: unique symbol }>()(
  "FileUnreadable",
  { message: Schema.String },
) {}

const findingsIn = Effect.fn(function* findingsIn(file: string) {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs
    .readFileString(file)
    .pipe(Effect.mapError(() => FileUnreadable.make({ message: `cannot read ${file}` })));
  return pipe(
    Str.split("\n")(text),
    Arr.head,
    Option.toArray,
    Arr.filter((line) => !Str.startsWith("# ")(line)),
    Arr.map(() => ({
      rule: "title",
      file,
      line: 1,
      column: 1,
      message: "The first line must be a title.",
    })),
  );
});

const printed = (findings: Findings): Effect.Effect<void> =>
  Console.log(
    pipe(
      findings,
      Arr.map((finding) => `${finding.file}: ${finding.message}`),
      Arr.join("\n"),
    ),
  );

/** @hime5 node-repo.test.command.titles.command */
const command = Command.make(
  "titles",
  {
    file: Argument.String("file"),
    printsItself: Flag.Boolean("prints-itself").pipe(Flag.withDefault(false)),
  },
  ({ file, printsItself }) =>
    Effect.gen(function* titles() {
      const findings = yield* findingsIn(file);
      if (printsItself) {
        return yield* printed(findings);
      }
      return yield* reportFindings({ findings, files: 1, rules: 1 });
    }),
);

start({ version: "1.2.3" }, { command });

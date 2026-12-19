import { baseName } from "@r_masseater/quinvaro";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Launch, Program } from "#/shell-commands/types.ts";
import { isShellAssignment } from "#/shell-words/index.ts";

/** @hime5 node-repo.shell-commands.launch.end-of-options */
const END_OF_OPTIONS = "--";
/** @hime5 node-repo.shell-commands.launch.next */
const NEXT = 1;
/** @hime5 node-repo.shell-commands.launch.top-level */
const TOP_LEVEL = 0;
/** @hime5 node-repo.shell-commands.launch.argument-feeder */
const ARGUMENT_FEEDER = "xargs";

/** @hime5 node-repo.shell-commands.launch.wrapper */
interface Wrapper {
  readonly valued: ReadonlySet<string>;
  readonly operands: number;
}

const wrapper = (valued: readonly string[], operands = TOP_LEVEL): Wrapper => ({
  valued: new Set(valued),
  operands,
});

/** @hime5 node-repo.shell-commands.launch.wrappers */
const WRAPPERS: ReadonlyMap<string, Wrapper> = new Map([
  ["env", wrapper(["-u", "--unset", "-C", "--chdir", "-S", "--split-string"])],
  ["command", wrapper([])],
  ["builtin", wrapper([])],
  ["exec", wrapper(["-a"])],
  ["nohup", wrapper([])],
  ["time", wrapper(["-f", "--format", "-o", "--output"])],
  ["nice", wrapper(["-n", "--adjustment"])],
  ["timeout", wrapper(["-s", "--signal", "-k", "--kill-after"], NEXT)],
  ["stdbuf", wrapper(["-i", "-o", "-e"])],
  ["sudo", wrapper(["-u", "-g", "-C", "-D", "-h", "-p", "-r", "-t", "-U", "-T"])],
  ["doas", wrapper(["-u", "-C"])],
  [
    ARGUMENT_FEEDER,
    wrapper([
      "-a",
      "-d",
      "-E",
      "-I",
      "-L",
      "-n",
      "-P",
      "-s",
      "--arg-file",
      "--delimiter",
      "--max-args",
      "--max-procs",
      "--max-chars",
    ]),
  ],
]);

const isOption = (word: string): boolean => Str.startsWith("-")(word) && word.length > NEXT;

const afterOptions = (words: readonly string[], at: number, valued: ReadonlySet<string>): number =>
  pipe(
    Arr.get(words, at),
    Option.match({
      onNone: () => at,
      onSome: (word) => {
        if (word === END_OF_OPTIONS) {
          return at + NEXT;
        }
        if (!isOption(word)) {
          return at;
        }
        if (valued.has(word)) {
          return afterOptions(words, at + NEXT + NEXT, valued);
        }
        return afterOptions(words, at + NEXT, valued);
      },
    }),
  );

export const launchFrom = (
  words: readonly string[],
  from: number,
  fed: boolean,
): Option.Option<Launch> =>
  pipe(
    Arr.findFirstIndex(Arr.drop(words, from), (word) => !isShellAssignment(word)),
    Option.map((offset) => from + offset),
    Option.flatMap((at) => {
      const name = baseName(words.at(at) ?? "");
      return Option.match(Option.fromNullishOr(WRAPPERS.get(name)), {
        onNone: () => Option.some({ at, fed }),
        onSome: (wrapping) =>
          launchFrom(
            words,
            afterOptions(words, at + NEXT, wrapping.valued) + wrapping.operands,
            fed || name === ARGUMENT_FEEDER,
          ),
      });
    }),
  );

const programAt = (words: readonly string[], index: number): Option.Option<Program> =>
  pipe(
    Arr.get(words, index),
    Option.map((first) => ({
      name: baseName(first),
      args: Arr.drop(words, index + NEXT),
    })),
  );

export const programOf = (words: readonly string[]): Option.Option<Program> =>
  pipe(
    launchFrom(words, TOP_LEVEL, false),
    Option.flatMap(({ at }) => programAt(words, at)),
  );

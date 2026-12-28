import { baseName } from "@r_masseater/quinvaro";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { launchFrom, programOf } from "./launch.ts";
import { afterOptions, isLong, isOption, optionValue, valued } from "./options.ts";
import type { Valued } from "./options.ts";
import type { Simple } from "./simple.ts";
import { fromDirectory } from "./variables.ts";

/** @hime5 dravonel.written.first */
const FIRST = 0;
/** @hime5 dravonel.written.next */
const NEXT = 1;
/** @hime5 dravonel.written.dash */
const DASH = "-";
/** @hime5 dravonel.written.end-of-options */
const END_OF_OPTIONS = "--";
/** @hime5 dravonel.written.in-place-letter */
const IN_PLACE_LETTER = "i";
/** @hime5 dravonel.written.in-place-name */
const IN_PLACE_NAME = "--in-place";
/** @hime5 dravonel.written.output-file */
const OUTPUT_FILE = "of=";

/** @hime5 dravonel.written.writer */
type Writer = (args: readonly string[], isFed: boolean) => readonly string[];

type Wanted = Parameters<typeof optionValue>[2];

/** @hime5 dravonel.written.target-directory */
const TARGET_DIRECTORY: Wanted = { letter: "t", name: "target-directory" };

const operandsAmong = (args: readonly string[], taking: Valued): readonly string[] => {
  const start = afterOptions(args, FIRST, taking);
  const rest = Arr.drop(args, start);
  if (args.at(start - NEXT) === END_OF_OPTIONS) {
    return rest;
  }
  return Arr.matchLeft(rest, {
    onEmpty: () => [],
    onNonEmpty: (operand, others) => [operand, ...operandsAmong(others, taking)],
  });
};

const valueGiven = (args: readonly string[], wanted: Wanted): Option.Option<string> =>
  pipe(
    optionValue(args, { from: FIRST, until: args.length }, wanted),
    Option.map(({ value }) => value),
  );

const every =
  (taking: Valued): Writer =>
  (args) =>
    operandsAmong(args, taking);

const inside = (sources: readonly string[], directory: string): readonly string[] => [
  directory,
  ...pipe(
    sources,
    Arr.map((source) => `${directory}/${baseName(source)}`),
  ),
];

const placed =
  (taking: Valued): Writer =>
  (args, isFed) => {
    const operands = operandsAmong(args, taking);
    if (isFed) {
      return operands;
    }
    return pipe(
      valueGiven(args, TARGET_DIRECTORY),
      Option.match({
        onSome: (directory) => inside(operands, directory),
        onNone: () =>
          Arr.matchRight(operands, {
            onEmpty: () => [],
            onNonEmpty: (sources, target) => inside(sources, target),
          }),
      }),
    );
  };

const linked =
  (taking: Valued): Writer =>
  (args, isFed) => {
    const operands = operandsAmong(args, taking);
    if (operands.length === NEXT) {
      return pipe(operands, Arr.map(baseName));
    }
    return placed(taking)(args, isFed);
  };

const moved =
  (taking: Valued): Writer =>
  (args, isFed) => [...operandsAmong(args, taking), ...placed(taking)(args, isFed)];

const givenBy =
  (wanted: Wanted): Writer =>
  (args) =>
    Option.toArray(valueGiven(args, wanted));

const editsInPlace =
  ({ letters }: Valued) =>
  (word: string): boolean => {
    if (isLong(word)) {
      return Str.startsWith(IN_PLACE_NAME)(word);
    }
    return (
      isOption(word) &&
      pipe(
        Str.slice(DASH.length)(word),
        Arr.fromIterable,
        Arr.takeWhile((letter) => !letters.has(letter)),
        Arr.contains(IN_PLACE_LETTER),
      )
    );
  };

const edited =
  (taking: Valued, scripts: readonly Wanted[]): Writer =>
  (args) => {
    if (!pipe(args, Arr.some(editsInPlace(taking)))) {
      return [];
    }
    const operands = pipe(operandsAmong(args, taking), Arr.filter(Str.isNonEmpty));
    if (
      pipe(
        scripts,
        Arr.some((wanted) => Option.isSome(valueGiven(args, wanted))),
      )
    ) {
      return operands;
    }
    return Arr.drop(operands, NEXT);
  };

const copiedBlocks: Writer = (args) =>
  pipe(args, Arr.filter(Str.startsWith(OUTPUT_FILE)), Arr.map(Str.slice(OUTPUT_FILE.length)));

/** @hime5 dravonel.written.writers */
const WRITERS: ReadonlyMap<string, Writer> = new Map([
  ["rm", every(valued())],
  ["rmdir", every(valued())],
  ["unlink", every(valued())],
  ["shred", every(valued("ns", ["iterations", "size"]))],
  ["truncate", every(valued("rs", ["reference", "size"]))],
  ["tee", every(valued())],
  ["sponge", every(valued())],
  ["chmod", every(valued("", ["reference"]))],
  ["chown", every(valued("", ["from", "reference"]))],
  ["chgrp", every(valued("", ["from", "reference"]))],
  ["mv", moved(valued("St", ["suffix", "target-directory"]))],
  ["cp", placed(valued("St", ["suffix", "target-directory"]))],
  ["ln", linked(valued("St", ["suffix", "target-directory"]))],
  ["install", placed(valued("Sgmot", ["group", "mode", "owner", "suffix", "target-directory"]))],
  ["rsync", placed(valued("Bef", ["exclude", "filter", "include", "rsh"]))],
  ["dd", copiedBlocks],
  [
    "sed",
    edited(valued("efl", ["expression", "file", "line-length"]), [
      { letter: "e", name: "expression" },
      { letter: "f", name: "file" },
    ]),
  ],
  [
    "perl",
    edited(valued("Ee"), [
      { letter: "e", name: "" },
      { letter: "E", name: "" },
    ]),
  ],
  ["curl", givenBy({ letter: "o", name: "output" })],
  ["wget", givenBy({ letter: "O", name: "output-document" })],
  ["sort", givenBy({ letter: "o", name: "output" })],
]);

export const writtenBy = ({ words, redirectTargets, variables }: Simple): readonly string[] => {
  const isFed = Option.exists(launchFrom(words), ({ fed }) => fed);
  const byProgram = pipe(
    programOf(words),
    Option.flatMap(({ name, args }) =>
      pipe(
        Option.fromNullishOr(WRITERS.get(name)),
        Option.map((write) => write(args, isFed)),
      ),
    ),
    Option.getOrElse((): readonly string[] => []),
  );
  return pipe([...redirectTargets, ...byProgram], Arr.map(fromDirectory(variables)), Arr.dedupe);
};

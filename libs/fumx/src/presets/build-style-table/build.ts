import { sortedRecord } from "@r_masseater/lint-host/collections";
import { Array as Arr, Effect, Record as Rec, Schema, pipe } from "effect";
import { VerovioToolkit } from "verovio/esm";
import createVerovioModule from "verovio/wasm-hum";

import { soundingsOf } from "#/analysis.ts";
import { midiToFumx } from "#/convert-midi/index.ts";
import { readSong } from "#/index.ts";
import { progressionOf } from "#/presets/degrees.ts";
import type { StyleTable, Transitions } from "#/presets/style-table.ts";

import { BACH_SOURCE, bachChorales } from "./corpus.ts";
import type { Score } from "./corpus.ts";

/**
 * Longest chord context, in steps, that the style table records.
 * @hime5 fumx.build.order
 */
const ORDER = 3;

/**
 * Times a chord must follow a context before the table keeps it, to drop one-off changes.
 * @hime5 fumx.build.min-count
 */
const MIN_COUNT = 2;

/**
 * Index of the first step that has a preceding chord to serve as context.
 * @hime5 fumx.build.first
 */
const FIRST = 1;

/** Schema constructor that the score reading error extends. */
const taggedError = Schema.TaggedError;

export class UnreadableScore extends taggedError<
  UnreadableScore,
  { readonly brand: unique symbol }
>()("UnreadableScore", { message: Schema.String }) {}

/** One observed chord change: the preceding context and the chord that came next. */
interface Transition {
  readonly context: string;
  readonly next: string;
}

/** Renders a chorale score to MIDI, reads it back as fumx and returns its chord degree tokens. */
const tokensOf = Effect.fn("tokensOf")(function* tokensOf(
  toolkit: Readonly<VerovioToolkit>,
  score: Score,
) {
  toolkit.loadData(score.kern);
  const bytes = Uint8Array.from(Buffer.from(toolkit.renderToMIDI(), "base64"));
  const fumx = yield* midiToFumx({ bytes, title: score.name });
  const read = yield* readSong({
    path: `/${score.name}.fumx`,
    read: () => Effect.succeed(fumx.text),
  });
  if (read.status === "invalid") {
    return yield* UnreadableScore.make({ message: `${score.name} did not read back as fumx` });
  }
  const soundings = soundingsOf(read.song);
  return pipe(
    progressionOf(soundings)(read.song),
    Arr.map((step) => step.token),
  );
});

/** Joins the given number of tokens before a position into one context string. */
const contextAt =
  (tokens: readonly string[], index: number) =>
  (length: number): string =>
    pipe(tokens, Arr.drop(index - length), Arr.take(length), Arr.join(" "));

/** Every change in a token sequence, paired with each context length up to the table order. */
const transitionsIn = (tokens: readonly string[]): readonly Transition[] =>
  pipe(
    Arr.makeBy(tokens.length, (index) => index),
    Arr.drop(FIRST),
    Arr.flatMap((index) =>
      pipe(
        Arr.range(FIRST, Math.min(ORDER, index)),
        Arr.map(contextAt(tokens, index)),
        Arr.map((context) => ({ context, next: Arr.getUnsafe(tokens, index) })),
      ),
    ),
  );

/** Counts how often each chord follows one context, keeping those seen often enough. */
const nextCounts = (
  transitions: Arr.NonEmptyReadonlyArray<Transition>,
): Readonly<Record<string, number>> =>
  sortedRecord(
    pipe(
      Arr.groupBy(transitions, (transition) => transition.next),
      Rec.map((group) => group.length),
      Rec.toEntries,
      Arr.filter(([, seen]) => seen >= MIN_COUNT),
    ),
  );

/**
 * Groups all changes by context into the sorted transition table, dropping contexts with nothing
 * kept.
 */
const transitionsOf = (all: readonly Transition[]): Transitions =>
  sortedRecord(
    pipe(
      Arr.groupBy(all, (transition) => transition.context),
      Rec.map(nextCounts),
      Rec.toEntries,
      Arr.filter(([, next]) => !Rec.isEmptyRecord(next)),
    ),
  );

/**
 * Builds the Bach chorale style table from the chorale corpus and reports how many scores and
 * contexts it holds.
 * @internal
 */
export const buildBachTable = Effect.fn("buildBachTable")(function* buildBachTable() {
  const module = yield* Effect.promise(() => createVerovioModule());
  const toolkit = new VerovioToolkit(module);
  const scores = yield* bachChorales();
  const sequences = yield* Effect.forEach(scores, (score) => tokensOf(toolkit, score), {
    concurrency: 1,
  });
  const transitions = pipe(sequences, Arr.flatMap(transitionsIn), transitionsOf);
  const table: StyleTable = {
    name: "Bach chorales",
    source: BACH_SOURCE,
    order: ORDER,
    transitions,
  };
  return { table, scores: scores.length, contexts: Rec.size(transitions) };
});

import { Array as Arr, Effect, FileSystem, Option, Path, Schema, pipe } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Timing } from "#/bench/index.ts";

import type { Run } from "./sample.ts";

/**
 * Wall-clock statistics hyperfine exports for one command, where the spread is null after a single
 * run.
 */
const Summary = Schema.Struct({
  mean: Schema.Finite,
  stddev: Schema.NullOr(Schema.Finite),
  count: Schema.Finite,
});

/**
 * One benchmarked command in the hyperfine export, of which only the wall-clock summary is read.
 */
const Result = Schema.Struct({ summary: Schema.Struct({ time_wall_clock: Summary }) });

/** Shape of the JSON file hyperfine writes with --export-json. */
const Export = Schema.Struct({ results: Schema.Array(Result) });

/** Parses the text of a hyperfine export file into its typed results. */
const decodeExport = Schema.decodeEffect(Schema.fromJsonString(Export));

/**
 * Factor that turns hyperfine's seconds into the milliseconds the bench reports.
 * @hime5 lint-bench.hyperfine.millis
 */
const MILLIS = 1000;

/**
 * Standard deviation assumed when hyperfine reports none, as after a single run.
 * @hime5 lint-bench.hyperfine.no-spread
 */
const NO_SPREAD = 0;

/**
 * Empty timing returned when the export holds no result for the command.
 * @hime5 lint-bench.hyperfine.empty-timing
 */
const NONE: Timing = { mean: 0, stddev: 0, runs: 0 };

/**
 * How many measured and warmup runs a case gets, and an optional command run before each of them.
 */
export type Plan = Readonly<{ runs: number; warmup: number; prepare?: string }>;

/**
 * Builds the hyperfine arguments for the preparation command, or none when the plan has no such
 * command.
 */
const prepareOf = (plan: Plan): readonly string[] =>
  pipe(
    Option.fromNullishOr(plan.prepare),
    Option.match({ onNone: (): readonly string[] => [], onSome: (text) => ["--prepare", text] }),
  );

/**
 * Converts a hyperfine result into the mean, spread and run count the bench reports, in
 * milliseconds.
 */
const timingOf = ({ summary }: typeof Result.Type): Timing => ({
  mean: summary.time_wall_clock.mean * MILLIS,
  stddev:
    Option.getOrElse(Option.fromNullishOr(summary.time_wall_clock.stddev), () => NO_SPREAD) *
    MILLIS,
  runs: summary.time_wall_clock.count,
});

/**
 * Benchmarks a command with hyperfine in its directory and reads back the timing of its first
 * result.
 * @internal
 */
export const hyperfine = Effect.fn("measure.hyperfine")(function* hyperfine(
  { command, cwd }: Run,
  plan: Plan,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  const exported = path.join(directory, "hyperfine.json");
  const options = [
    "--ignore-failure",
    "--shell=bash",
    "--style=none",
    `--warmup=${plan.warmup}`,
    `--runs=${plan.runs}`,
    ...prepareOf(plan),
    `--export-json=${exported}`,
    command,
  ];
  yield* spawner.string(ChildProcess.make("hyperfine", options, { cwd, extendEnv: true }));
  const text = yield* fileSystem.readFileString(exported);
  const decoded = yield* decodeExport(text);
  return pipe(
    Arr.head(decoded.results),
    Option.map(timingOf),
    Option.getOrElse(() => NONE),
  );
}, Effect.scoped);

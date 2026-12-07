import {
  Array as Arr,
  Effect,
  FileSystem,
  Number as Num,
  Option,
  Path,
  Record as Rec,
  pipe,
} from "effect";

import type { Case, Context, Measurement } from "#/bench/index.ts";

import { hyperfine } from "./hyperfine.ts";
import { sampleRun } from "./sample.ts";

/**
 * Most warm runs a case gets even when it is fast.
 * @hime5 lint-bench.measure.maximum-runs
 */
const MAXIMUM_RUNS = 10;

/**
 * Most cold runs a case gets, since each clears caches first.
 * @hime5 lint-bench.measure.cold-runs
 */
const COLD_RUNS = 3;

/**
 * Shell command that flushes the kernel page cache before a cold run.
 * @hime5 lint-bench.measure.drop-caches
 */
const DROP_CACHES = "sync; echo 3 > /proc/sys/vm/drop_caches";

/**
 * Factor of the probe time that must fit in the budget for a warmup run.
 * @hime5 lint-bench.measure.half
 */
const HALF = 2;

/**
 * Floor for runs and probe time, so a case always runs and the division never divides by zero.
 * @hime5 lint-bench.measure.at-least-one
 */
const AT_LEAST_ONE = 1;

/**
 * Warmup count of cold runs, which must start with empty caches.
 * @hime5 lint-bench.measure.no-warmup
 */
const NO_WARMUP = 0;

/** Time budget of each case and whether cold runs drop the page cache. */
export type Settings = Readonly<{ budgetMillis: number; dropCaches: boolean }>;

/** Duration of a probe run and the time a case may take. */
export type Budget = Readonly<{ probeMillis: number; budgetMillis: number }>;

/** Writes a case's files into the corpus and returns their paths. */
const write = Effect.fn(function* write(cwd: string, files: Readonly<Record<string, string>>) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = pipe(
    Rec.toEntries(files),
    Arr.map(([name, text]) => [path.join(cwd, name), text] as const),
  );
  yield* Effect.forEach(entries, ([file, text]) => fileSystem.writeFileString(file, text), {
    concurrency: "unbounded",
  });
  return pipe(
    entries,
    Arr.map(([file]) => file),
  );
});

/** Deletes the files a case wrote, ignoring failures. */
const remove = Effect.fn(function* remove(written: readonly string[]) {
  const fileSystem = yield* FileSystem.FileSystem;
  yield* Effect.forEach(written, (file) => fileSystem.remove(file, { force: true }), {
    concurrency: "unbounded",
  }).pipe(Effect.ignore);
});

/** Shell command that deletes a cache directory. */
const removal = (directory: string): string => `rm -rf ${directory}`;

/** Shell commands that delete every cache directory of a case. */
const removals = (caches: readonly string[]): readonly string[] => pipe(caches, Arr.map(removal));

/**
 * Shell command run before each cold run, dropping the page cache when asked and deleting the
 * tool's caches.
 */
const prepareOf = (caches: readonly string[], dropCaches: boolean): string =>
  pipe(
    Option.liftPredicate(DROP_CACHES, () => dropCaches),
    Option.toArray,
    Arr.appendAll(removals(caches)),
    Arr.append("true"),
    Arr.join("; "),
  );

/** Chooses how many runs and whether a warmup fit into the budget from the probe duration. */
export const planOf = ({
  probeMillis,
  budgetMillis,
}: Budget): Readonly<{ runs: number; warmup: number }> => {
  const fitting = Math.floor(budgetMillis / Math.max(probeMillis, AT_LEAST_ONE));
  return {
    runs: Num.clamp(fitting, { minimum: AT_LEAST_ONE, maximum: MAXIMUM_RUNS }),
    warmup: Number(probeMillis * HALF < budgetMillis),
  };
};

/** Carries a case's keys into its measurement when it has any. */
const keysOf = (benchCase: Case): Partial<Pick<Measurement, "keys">> =>
  pipe(
    Option.fromNullishOr(benchCase.keys),
    Option.match({ onNone: () => ({}), onSome: (keys) => ({ keys }) }),
  );

/**
 * Measures one case with warm and cold hyperfine runs sized to its budget and records its findings
 * and peak memory.
 * @internal
 */
export const measureCase = Effect.fn("measure.case")(function* measureCase(
  benchCase: Case,
  context: Context,
  settings: Settings,
) {
  const run = { command: benchCase.command(context), cwd: context.corpus };
  yield* Effect.acquireRelease(write(context.corpus, benchCase.files(context)), remove);
  const probe = yield* sampleRun(run);
  const { runs, warmup } = planOf({
    probeMillis: probe.millis,
    budgetMillis: settings.budgetMillis,
  });
  const warm = yield* hyperfine(run, { runs, warmup });
  const cold = yield* hyperfine(run, {
    runs: Math.min(runs, COLD_RUNS),
    warmup: NO_WARMUP,
    prepare: prepareOf(benchCase.caches(context), settings.dropCaches),
  });
  const found = benchCase.findings(probe.stdout);
  return {
    family: benchCase.family,
    tool: benchCase.tool,
    version: benchCase.version,
    own: benchCase.own,
    corpus: benchCase.corpus,
    scope: benchCase.scope,
    cold,
    warm,
    peakRssMegabytes: probe.peakRssMegabytes,
    findings: found.length,
    found,
    ...keysOf(benchCase),
  } satisfies Measurement;
}, Effect.scoped);

import {
  Array as Arr,
  Clock,
  Effect,
  Fiber,
  FileSystem,
  Number as Num,
  Option,
  Ref,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/**
 * Bytes in a kilobyte, used to turn the kB figures of /proc status into bytes.
 * @hime5 lint-bench.sample.kilobyte
 */
const KILOBYTE = 1024;

/**
 * Bytes in a megabyte, used to report peak resident memory in megabytes.
 * @hime5 lint-bench.sample.megabyte
 */
const MEGABYTE = KILOBYTE * KILOBYTE;

/**
 * Pause between memory samples of the running process tree.
 * @hime5 lint-bench.sample.interval
 */
const INTERVAL = "10 millis";

/**
 * Starting peak and the fallback when a status file holds no resident set size.
 * @hime5 lint-bench.sample.nothing
 */
const NOTHING = 0;

/**
 * Matches the VmRSS line of a /proc status file and captures its kilobytes.
 * @hime5 lint-bench.sample.rss-line
 */
const RSS = /^VmRSS:\s+(?<kilobytes>\d+) kB$/mu;

/** A shell command to measure and the directory it runs in. */
export type Run = Readonly<{ command: string; cwd: string }>;

/** Reads a file under /proc, giving empty text when the process has already exited. */
const read = Effect.fn(function* read(file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(file).pipe(Effect.orElseSucceed(() => ""));
});

/** Splits the space-separated pids listed in a /proc children file. */
const childrenOf = (text: string): readonly string[] =>
  pipe(Str.split(text, " "), Arr.filter(Str.isNonEmpty));

/** Collects a process and all its descendants, so memory of subprocesses counts too. */
const treeOf = (pid: string): Effect.Effect<readonly string[], never, FileSystem.FileSystem> =>
  read(`/proc/${pid}/task/${pid}/children`).pipe(
    Effect.flatMap((text) => Effect.forEach(childrenOf(text), treeOf, { concurrency: 1 })),
    Effect.map((children) => [pid, ...Arr.flatten(children)]),
  );

/** Extracts the resident memory in kilobytes from a /proc status text, or zero when absent. */
const kilobytesIn = (status: string): number =>
  pipe(
    Option.fromNullishOr(RSS.exec(status)),
    Option.flatMap((found) => Option.fromNullishOr(found.groups)),
    Option.flatMap((groups) => Option.fromNullishOr(groups["kilobytes"])),
    Option.map(Number),
    Option.getOrElse(() => NOTHING),
  );

/** Reads the resident memory in bytes of one process. */
const rssOf = (pid: string): Effect.Effect<number, never, FileSystem.FileSystem> =>
  read(`/proc/${pid}/status`).pipe(Effect.map((status) => kilobytesIn(status) * KILOBYTE));

/** Sums the resident memory of a process and all its descendants. */
const treeRss = (pid: string): Effect.Effect<number, never, FileSystem.FileSystem> =>
  treeOf(pid).pipe(
    Effect.flatMap((pids) => Effect.forEach(pids, rssOf, { concurrency: 1 })),
    Effect.map(Num.sumAll),
  );

/** Polls the memory of a process tree forever and keeps the highest total seen. */
const samplePeak = (
  peak: Ref.Ref<number>,
  pid: string,
): Effect.Effect<never, never, FileSystem.FileSystem> =>
  treeRss(pid).pipe(
    Effect.flatMap((rss) => Ref.update(peak, Num.max(rss))),
    Effect.delay(INTERVAL),
    Effect.forever,
  );

/**
 * Runs a command once while sampling its peak memory, and reports its elapsed time, peak memory in
 * megabytes and output.
 * @internal
 */
export const sampleRun = Effect.fn("measure.sample")(function* sampleRun({ command, cwd }: Run) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const peak = yield* Ref.make(NOTHING);
  const started = yield* Clock.currentTimeMillis;
  const handle = yield* spawner.spawn(
    ChildProcess.make("bash", ["-c", command], { cwd, extendEnv: true, stderr: "ignore" }),
  );
  const sampler = yield* Effect.forkScoped(samplePeak(peak, String(handle.pid)));
  const stdout = yield* handle.stdout.pipe(Stream.decodeText, Stream.mkString);
  const finished = yield* handle.exitCode.pipe(Effect.andThen(Clock.currentTimeMillis));
  const rss = yield* Fiber.interrupt(sampler).pipe(Effect.andThen(Ref.get(peak)));
  return { millis: finished - started, peakRssMegabytes: rss / MEGABYTE, stdout };
}, Effect.scoped);

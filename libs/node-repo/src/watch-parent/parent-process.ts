import { Duration, Effect, Option, Schedule, pipe } from "effect";

/**
 * How often a child process checks whether its parent is still alive.
 * @hime5 node-repo.parent-process.check-interval
 */
const PARENT_CHECK_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/**
 * Signal that only checks a process exists without affecting it.
 * @hime5 node-repo.parent-process.signal-probe
 */
const SIGNAL_PROBE = 0;

/** Tells whether a process is still running. */
const isAlive = (pid: number): boolean => {
  try {
    return globalThis.process.kill(pid, SIGNAL_PROBE);
  } catch {
    return false;
  }
};

/** Waits until a process exits. */
const untilExits = (pid: number): Effect.Effect<void> =>
  Effect.sync(() => isAlive(pid)).pipe(
    Effect.repeat({ schedule: Schedule.spaced(PARENT_CHECK_INTERVAL), while: (alive) => alive }),
    Effect.asVoid,
  );

/**
 * Runs a program until it ends or its parent process exits, so no child outlives the session that
 * started it.
 */
export const whileParentAlive =
  (parentPid: Option.Option<string>) =>
  <Value, Failure, Requirements>(
    program: Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<void, Failure, Requirements> => {
    const parentExit = pipe(
      parentPid,
      Option.map((pid) => untilExits(globalThis.Number(pid))),
      Option.getOrElse(() => Effect.never),
    );
    return program.pipe(Effect.asVoid, Effect.raceFirst(parentExit));
  };

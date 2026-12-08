import { Duration, Effect, Option, Schedule, pipe } from "effect";

/** @hime5 node-repo.parent-process.check-interval How often a child process checks whether its parent is still alive. */
const PARENT_CHECK_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/** @hime5 node-repo.parent-process.signal-probe Signal that only checks a process exists without affecting it. */
const SIGNAL_PROBE = 0;

const isAlive = (pid: number): boolean => {
  try {
    return globalThis.process.kill(pid, SIGNAL_PROBE);
  } catch {
    return false;
  }
};

const untilExits = (pid: number): Effect.Effect<void> =>
  Effect.sync(() => isAlive(pid)).pipe(
    Effect.repeat({ schedule: Schedule.spaced(PARENT_CHECK_INTERVAL), while: (alive) => alive }),
    Effect.asVoid,
  );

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

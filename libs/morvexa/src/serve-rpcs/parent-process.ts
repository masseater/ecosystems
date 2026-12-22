import { Duration, Effect, Option, Schedule, pipe } from "effect";

/** @hime5 morvexa.parent-process.check-interval */
const CHECK_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/** @hime5 morvexa.parent-process.signal-probe */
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
    Effect.repeat({ schedule: Schedule.spaced(CHECK_INTERVAL), while: (alive) => alive }),
    Effect.asVoid,
  );

/** @internal */
export const untilParentExits = (parentPid: Option.Option<string>): Effect.Effect<void> =>
  pipe(
    parentPid,
    Option.map((pid) => untilExits(globalThis.Number(pid))),
    Option.getOrElse(() => Effect.never),
  );

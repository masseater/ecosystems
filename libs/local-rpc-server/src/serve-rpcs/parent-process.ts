import { Duration, Effect, Option, Predicate, Schedule, pipe } from "effect";

/** @hime5 local-rpc-server.parent-process.check-interval */
const CHECK_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/** @hime5 local-rpc-server.parent-process.signal-probe */
const SIGNAL_PROBE = 0;

/** @hime5 local-rpc-server.parent-process.not-permitted */
const NOT_PERMITTED = "EPERM";

const isAlive = (pid: number): boolean => {
  try {
    return globalThis.process.kill(pid, SIGNAL_PROBE);
  } catch (error) {
    return Predicate.hasProperty(error, "code") && error.code === NOT_PERMITTED;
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

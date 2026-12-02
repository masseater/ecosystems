import { Cause, Effect, Option } from "effect";
import type { Stdio } from "effect";

import { isHookBlocked, writeStderr } from "./hook-io.ts";
import type { HookBlocked } from "./hook-io.ts";
import { runMain } from "./run-main.ts";
import type { Platform } from "./run-main.ts";

const blockedIn = <Failure>(cause: Cause.Cause<Failure>): Option.Option<HookBlocked> =>
  Cause.findErrorOption(cause).pipe(
    Option.filter((error): error is Failure & HookBlocked => isHookBlocked(error)),
  );

const reportBlocked = <Failure>(
  cause: Cause.Cause<Failure>,
): Effect.Effect<void, never, Stdio.Stdio> =>
  Option.match(blockedIn(cause), {
    onNone: () => Effect.void,
    onSome: (blocked) => writeStderr(`${blocked.reason}\n`),
  });

/** @internal */
export const runHook =
  (serviceName: string) =>
  <Success, Failure>(program: Effect.Effect<Success, Failure, Platform>): void => {
    runMain(serviceName)(program.pipe(Effect.tapCause(reportBlocked)));
  };

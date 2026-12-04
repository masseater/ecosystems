import { Array as Arr, Effect, FileSystem, Option, Path, String as Str, pipe } from "effect";

import { ownerCommand } from "./owner-command.ts";

const OFF = "disable";

const turnsOn = (args: string): boolean =>
  !pipe(
    Str.split(args, /\s+/u),
    Arr.head,
    Option.exists((word) => word === OFF),
  );

export const ownerSwitch = (prompt: string, commands: readonly string[]): Option.Option<boolean> =>
  Option.map(ownerCommand(prompt, commands), turnsOn);

const markerOf = Effect.fn("markerOf")(function* markerOf(directory: string, session: string) {
  const path = yield* Path.Path;
  return path.join(directory, path.basename(session));
});

/** @internal */
export const switchSession = Effect.fn("switchSession")(function* switchSession(
  directory: string,
  session: string,
  on: boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const marker = yield* markerOf(directory, session);
  if (!on) {
    return yield* fs.remove(marker, { force: true });
  }
  yield* fs.makeDirectory(directory, { recursive: true });
  return yield* fs.writeFileString(marker, "");
});

/** @internal */
export const sessionSwitchedOn = Effect.fn("sessionSwitchedOn")(function* sessionSwitchedOn(
  directory: string,
  session: string,
) {
  const fs = yield* FileSystem.FileSystem;
  if (Str.isEmpty(session)) {
    return false;
  }
  const marker = yield* markerOf(directory, session);
  return yield* fs.exists(marker).pipe(Effect.orElseSucceed(() => false));
});

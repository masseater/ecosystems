import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Option,
  Path,
  Schema,
  String as Str,
  pipe,
} from "effect";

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

const blank = Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed("")));

export const OwnerPrompt = Schema.Struct({ prompt: blank, session_id: blank });

const directoryOf = Effect.fn("directoryOf")(function* directoryOf(name: string) {
  const path = yield* Path.Path;
  const data = yield* Config.NonEmptyString("CLAUDE_PLUGIN_DATA");
  return path.join(data, name);
});

const markerOf = Effect.fn("markerOf")(function* markerOf(directory: string, session: string) {
  const path = yield* Path.Path;
  return path.join(directory, path.basename(session));
});

/** @internal */
export const switchSession = Effect.fn("switchSession")(function* switchSession(
  name: string,
  session: string,
  on: boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* directoryOf(name);
  const marker = yield* markerOf(directory, session);
  if (!on) {
    return yield* fs.remove(marker, { force: true });
  }
  yield* fs.makeDirectory(directory, { recursive: true });
  return yield* fs.writeFileString(marker, "");
});

/** @internal */
export const sessionSwitchedOn = Effect.fn("sessionSwitchedOn")(
  function* sessionSwitchedOn(name: string, session: string) {
    const fs = yield* FileSystem.FileSystem;
    if (Str.isEmpty(session)) {
      return false;
    }
    const directory = yield* directoryOf(name);
    const marker = yield* markerOf(directory, session);
    return yield* fs.exists(marker);
  },
  Effect.orElseSucceed(() => false),
);

/** @internal */
export const followOwnerSwitch = Effect.fn("followOwnerSwitch")(function* followOwnerSwitch(
  input: typeof OwnerPrompt.Type,
  name: string,
  commands: readonly string[],
) {
  if (Str.isEmpty(input.session_id)) {
    return;
  }
  yield* Option.match(ownerSwitch(input.prompt, commands), {
    onNone: () => Effect.void,
    onSome: (on) => switchSession(name, input.session_id, on),
  });
});

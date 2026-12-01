import { Command } from "effect/cli";

import { wakeOnRedMain } from "#/features/wake-project/index.ts";

/** @internal */
export const wakeCommand = Command.make("wake", {}, () => wakeOnRedMain()).pipe(
  Command.withDescription(
    "Tells the credential broker that this GitHub Actions run failed, so the project gets asked to fix it",
  ),
);

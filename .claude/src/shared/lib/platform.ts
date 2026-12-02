import { Context } from "effect";
import type { Effect } from "effect";

export type Sink = "stdout" | "stderr";

export interface CommandResult {
  readonly succeeded: boolean;
  readonly stdout: string;
  readonly output: string;
}

export class HookPlatform extends Context.Service<
  HookPlatform,
  {
    readonly runCommand: (command: string, args: readonly string[]) => Effect.Effect<CommandResult>;
    readonly readStdin: Effect.Effect<string>;
    readonly write: (sink: Sink, text: string) => Effect.Effect<void>;
    readonly exists: (file: string) => Effect.Effect<boolean>;
    readonly readText: (file: string) => Effect.Effect<string>;
    readonly resolve: (...segments: readonly string[]) => string;
    readonly join: (...segments: readonly string[]) => string;
    readonly relative: (from: string, to: string) => string;
    readonly sep: string;
  }
>()("claude-harness/shared/lib/platform/HookPlatform") {}

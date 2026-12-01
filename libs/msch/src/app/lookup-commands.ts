import { callersCommand } from "./callers-command.ts";
import { exitsCommand } from "./exits-command.ts";
import { publishedCommand } from "./published-command.ts";
import { refsCommand } from "./refs-command.ts";
import { upstreamCommand } from "./upstream-command.ts";

/** @internal */
export const LOOKUP_COMMANDS = [
  callersCommand,
  exitsCommand,
  publishedCommand,
  refsCommand,
  upstreamCommand,
] as const;

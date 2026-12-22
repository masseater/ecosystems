import { Context } from "effect";

/**
 * @hime5 node-repo.run-main.command-name
 * @internal
 */
export const CommandName = Context.Reference<string>("node-repo/command/CommandName", {
  defaultValue: () => "command",
});

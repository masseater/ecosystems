import { Effect } from "effect";

import { mcpAccess } from "#/media-notes/index.ts";
import type { McpAccess } from "#/media-notes/index.ts";
import { runtime } from "#/runtime.ts";

const commandOf = (name: string, { url, token }: McpAccess): string =>
  `claude mcp add --transport http ${name} ${url} --header "Authorization: Bearer ${token}"`;

/** @hime5 desktop-shell.access.copy-command Action that copies the command registering the MCP server under a chosen name to the clipboard, so a person can paste it into a terminal. @internal */
export const copyAtom = runtime.fn((name: string) =>
  mcpAccess.pipe(
    Effect.flatMap((access) =>
      Effect.promise(() => navigator.clipboard.writeText(commandOf(name, access))),
    ),
  ),
);

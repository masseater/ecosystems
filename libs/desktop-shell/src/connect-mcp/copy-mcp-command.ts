import { Button } from "@r_masseater/dorvelin";
import { Effect, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Check, CircleAlert, Copy } from "lucide";
import type { IconNode } from "lucide";

import { Icon } from "#/icon.ts";
import type { McpAccess } from "#/media-notes/media-protocol.ts";
import { ApiFailed, mcpAccess } from "#/media-notes/media.ts";

/** @hime5 desktop-shell.copy-mcp-command.label */
const LABEL = "MCP";

/** @hime5 desktop-shell.copy-mcp-command.hint */
const HINT = "Claude Code に追加するコマンドをコピー";

/** @hime5 desktop-shell.copy-mcp-command.copied */
const COPIED = "コピーしました";

/** @hime5 desktop-shell.copy-mcp-command.failed */
const FAILED = "コピーできませんでした";

/** @hime5 desktop-shell.copy-mcp-command.status */
const StatusSchema = Schema.Literals(["idle", "copied", "failed"]);

const commandOf = (name: string, { url, token }: McpAccess): string =>
  `claude mcp add --transport http ${name} ${url} --header "Authorization: Bearer ${token}"`;

const thrown = (cause: unknown): ApiFailed => ApiFailed.make({ message: String(cause) });

/** @internal */
export class CopyMcpAccess extends Command.Service<CopyMcpAccess>()("desktop-shell/CopyMcpAccess", {
  args: { name: Schema.String },
  error: ApiFailed,
}) {}

/** @hime5 desktop-shell.copy-mcp-command.copying */
const copying = CopyMcpAccess.toLayer(({ name }) =>
  mcpAccess.pipe(
    Effect.flatMap((access) =>
      Effect.tryPromise({
        try: () => navigator.clipboard.writeText(commandOf(name, access)),
        catch: thrown,
      }),
    ),
  ),
);

/** @hime5 desktop-shell.copy-mcp-command.message */
const CopyMessage = UiSchema.TaggedEnum({
  ClickedCopy: {},
  SucceededCopy: {},
  FailedCopy: {},
});

/** @hime5 desktop-shell.copy-mcp-command.icons */
const ICONS: Record<typeof StatusSchema.Type, IconNode> = {
  idle: Copy,
  copied: Check,
  failed: CircleAlert,
};

/** @hime5 desktop-shell.copy-mcp-command.notes */
const NOTES: Record<typeof StatusSchema.Type, string> = {
  idle: "",
  copied: COPIED,
  failed: FAILED,
};

/**
 * A button that copies `claude mcp add --transport http <name> <url> --header
 * "Authorization: Bearer <token>"` from the app's `mcp_access` command.
 *
 * @stability experimental
 */
export const CopyMcpCommand = Html.component({
  name: "CopyMcpCommand",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Struct({ status: StatusSchema }),
  message: CopyMessage,
})
  .make({
    init: () => ({ status: "idle" as const }),
    update: {
      ClickedCopy: (step) =>
        step.evolve({ status: "idle" }).run(
          CopyMcpAccess.make({ name: step.props.name }).pipe(
            Command.match({
              onSuccess: () => CopyMessage.SucceededCopy(),
              onFailure: () => CopyMessage.FailedCopy(),
            }),
          ),
        ),
      SucceededCopy: (step) => step.evolve({ status: "copied" }),
      FailedCopy: (step) => step.evolve({ status: "failed" }),
    },
    view: (html, { status }) => {
      const copy = html.button
        .attrs({ type: "button", title: HINT })
        .children(Icon(html, ICONS[status]), LABEL);
      return html.span.class("dsh-copy-mcp").children(
        Button(html, {
          element: copy,
          props: { pending: html.isRunning(CopyMcpAccess) },
          onPress: CopyMessage.ClickedCopy(),
        }),
        html.output.attr("data-status", status).children(NOTES[status]),
      );
    },
  })
  .pipe(Component.provide(copying));

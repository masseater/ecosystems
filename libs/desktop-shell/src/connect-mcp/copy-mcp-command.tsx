import { useAtom } from "@effect/atom-react";
import { Button } from "@r_masseater/react-ui/button";
import { AsyncResult } from "effect/reactivity";
import { Check, Copy } from "lucide-react";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { copyAtom } from "#/connect-mcp/access.ts";

/**
 * Button text naming what the copied command connects.
 * @hime5 desktop-shell.copy-mcp-command.label
 */
const LABEL = "MCP";

/**
 * Tooltip explaining that the button copies the command that adds the server to Claude Code.
 * @hime5 desktop-shell.copy-mcp-command.hint
 */
const HINT = "Claude Code に追加するコマンドをコピー";

/**
 * Screen reader announcement after the command was copied.
 * @hime5 desktop-shell.copy-mcp-command.copied
 */
const COPIED = "コピーしました";

/**
 * Screen reader announcement when copying failed.
 * @hime5 desktop-shell.copy-mcp-command.failed
 */
const FAILED = "コピーできませんでした";

/**
 * Empty announcement before any copy attempt.
 * @hime5 desktop-shell.copy-mcp-command.silent
 */
const SILENT = "";

/** Shows a check mark once the command was copied and a copy icon before. */
const iconOf = (done: boolean): ReactNode => {
  if (done) {
    return <Check aria-hidden="true" />;
  }
  return <Copy aria-hidden="true" />;
};

/** Picks what screen readers announce for the copy attempt. */
const statusOf = (done: boolean, failed: boolean): string => {
  if (done) {
    return COPIED;
  }
  if (failed) {
    return FAILED;
  }
  return SILENT;
};

/**
 * Button that copies the command adding a named MCP server to Claude Code, announcing the outcome
 * to screen readers.
 */
export const CopyMcpCommand = ({ name }: Readonly<{ name: string }>): ReactNode => {
  const [copied, copy] = useAtom(copyAtom);
  const click = useCallback(() => {
    copy(name);
  }, [copy, name]);
  return (
    <>
      <Button variant="outline" title={HINT} onClick={click}>
        {iconOf(AsyncResult.isSuccess(copied))}
        {LABEL}
      </Button>
      <output className="sr-only">
        {statusOf(AsyncResult.isSuccess(copied), AsyncResult.isFailure(copied))}
      </output>
    </>
  );
};

import { useAtom } from "@effect/atom-react";
import { Button } from "@r_masseater/react-ui/button";
import { AsyncResult } from "effect/reactivity";
import { Check, Copy } from "lucide-react";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { copyAtom } from "#/connect-mcp/access.ts";

/** @hime5 desktop-shell.copy-mcp-command.label Button text naming what the copied command connects. */
const LABEL = "MCP";

/** @hime5 desktop-shell.copy-mcp-command.hint Tooltip explaining that the button copies the command that adds the server to Claude Code. */
const HINT = "Claude Code に追加するコマンドをコピー";

/** @hime5 desktop-shell.copy-mcp-command.copied Screen reader announcement after the command was copied. */
const COPIED = "コピーしました";

/** @hime5 desktop-shell.copy-mcp-command.failed Screen reader announcement when copying failed. */
const FAILED = "コピーできませんでした";

/** @hime5 desktop-shell.copy-mcp-command.silent Empty announcement before any copy attempt. */
const SILENT = "";

const iconOf = (done: boolean): ReactNode => {
  if (done) {
    return <Check aria-hidden="true" />;
  }
  return <Copy aria-hidden="true" />;
};

const statusOf = (done: boolean, failed: boolean): string => {
  if (done) {
    return COPIED;
  }
  if (failed) {
    return FAILED;
  }
  return SILENT;
};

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

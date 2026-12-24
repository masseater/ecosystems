import { useAtom } from "@effect/atom-react";
import { Button } from "@r_masseater/react-ui/button";
import { AsyncResult } from "effect/reactivity";
import { Check, CircleAlert, Copy } from "lucide-react";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { copyAtom } from "#/connect-mcp/access.ts";

/** @hime5 desktop-shell.copy-mcp-command.label */
const LABEL = "MCP";

/** @hime5 desktop-shell.copy-mcp-command.hint */
const HINT = "Claude Code に追加するコマンドをコピー";

/** @hime5 desktop-shell.copy-mcp-command.copied */
const COPIED = "コピーしました";

/** @hime5 desktop-shell.copy-mcp-command.failed */
const FAILED = "コピーできませんでした";

/** @hime5 desktop-shell.copy-mcp-command.silent */
const SILENT = "";

const iconOf = (done: boolean, failed: boolean): ReactNode => {
  if (done) {
    return <Check aria-hidden="true" />;
  }
  if (failed) {
    return <CircleAlert aria-hidden="true" />;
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

const outputLook = (failed: boolean): string => {
  if (failed) {
    return "text-destructive text-xs";
  }
  return "sr-only";
};

export const CopyMcpCommand = ({ name }: Readonly<{ name: string }>): ReactNode => {
  const [copied, copy] = useAtom(copyAtom);
  const done = AsyncResult.isSuccess(copied);
  const failed = AsyncResult.isFailure(copied);
  const click = useCallback(() => {
    copy(name);
  }, [copy, name]);
  return (
    <>
      <Button variant="outline" title={HINT} onClick={click}>
        {iconOf(done, failed)}
        {LABEL}
      </Button>
      <output className={outputLook(failed)}>{statusOf(done, failed)}</output>
    </>
  );
};

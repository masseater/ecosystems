import { useAtom } from "@effect/atom-react";
import { Button } from "@r_masseater/react-ui/button";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { LoaderCircle } from "lucide-react";
import { useCallback, useId } from "react";
import type { ChangeEvent, ReactNode, SubmitEvent } from "react";

import { ChooseFile } from "#/open-media/choose-file.tsx";
import { linkAtom, openLinkAtom } from "#/open-media/open.ts";
import { Refusal } from "#/open-media/refusal.tsx";
import { useFileDrop } from "#/open-media/use-file-drop.ts";

/**
 * Japanese label of the button that opens the entered link.
 * @hime5 desktop-shell.open-bar.open-label
 */
const OPEN = "開く";

/**
 * Form where the user enters a media link, or chooses or drops a file, to open it, showing why an
 * opening was refused.
 */
export const OpenBar = ({
  files,
  label,
}: Readonly<{ files: boolean; label: string }>): ReactNode => {
  const [link, setLink] = useAtom(linkAtom);
  const [opened, open] = useAtom(openLinkAtom);
  const refusalId = useId();
  const failed = AsyncResult.isFailure(opened);
  useFileDrop(files);
  const submit = useCallback(
    (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      open(link);
    },
    [open, link],
  );
  const change = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      setLink(event.currentTarget.value);
    },
    [setLink],
  );
  return (
    <form className="flex flex-wrap gap-2" onSubmit={submit}>
      <input
        type="url"
        value={link}
        aria-label={label}
        aria-invalid={failed}
        aria-describedby={Option.getOrUndefined(Option.liftPredicate(refusalId, () => failed))}
        placeholder="https://"
        className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-9 min-w-0 flex-1 rounded-md border px-3 font-mono text-sm outline-none focus-visible:ring-3"
        onChange={change}
      />
      <Button type="submit" disabled={opened.waiting}>
        {opened.waiting && <LoaderCircle className="animate-spin" />}
        {OPEN}
      </Button>
      {files && <ChooseFile />}
      <Refusal id={refusalId} />
    </form>
  );
};

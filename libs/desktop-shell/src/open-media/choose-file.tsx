import { useAtom } from "@effect/atom-react";
import { Button } from "@r_masseater/react-ui/button";
import { FolderOpen } from "lucide-react";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { chooseFileAtom } from "#/open-media/open.ts";

/**
 * Japanese button label inviting the user to open a file.
 * @hime5 desktop-shell.choose-file.label
 */
const CHOOSE = "ファイルを開く";

/** Button that opens the file picker for a media file, disabled while a choice is pending. */
export const ChooseFile = (): ReactNode => {
  const [chosen, choose] = useAtom(chooseFileAtom);
  const click = useCallback(() => {
    choose();
  }, [choose]);
  return (
    <Button type="button" variant="outline" disabled={chosen.waiting} onClick={click}>
      <FolderOpen aria-hidden="true" />
      {CHOOSE}
    </Button>
  );
};

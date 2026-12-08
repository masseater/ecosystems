import { useAtom } from "@effect/atom-react";
import { Button } from "@r_masseater/react-ui/button";
import { FolderOpen } from "lucide-react";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { chooseFileAtom } from "#/open-media/open.ts";

/** @hime5 desktop-shell.choose-file.label Japanese button label inviting the user to open a file. */
const CHOOSE = "ファイルを開く";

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

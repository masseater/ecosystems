import type { ReactNode } from "react";

import { ButtonRow } from "./button-row.test.support.tsx";
import type { ButtonSample } from "./button-row.test.support.tsx";
import { LinkButton } from "./link-button.test.support.tsx";
import { Shot } from "./shot.test.support.tsx";

/** @hime5 ui-gallery.test.button-shot.variants */
const VARIANTS: readonly ButtonSample[] = [
  { label: "Save" },
  { label: "Draft", variant: "secondary" },
  { label: "Cancel", variant: "outline" },
  { label: "Close", variant: "ghost" },
  { label: "Delete", variant: "destructive" },
  { label: "Details", variant: "link" },
];

/** @hime5 ui-gallery.test.button-shot.sizes */
const SIZES: readonly ButtonSample[] = [
  { label: "xs", size: "xs" },
  { label: "sm", size: "sm" },
  { label: "default", size: "default" },
  { label: "lg", size: "lg" },
  { label: "Disabled", disabled: true },
];

export const ButtonShot = (): ReactNode => (
  <Shot width="w-160">
    <ButtonRow samples={VARIANTS} />
    <ButtonRow samples={SIZES}>
      <LinkButton />
    </ButtonRow>
  </Shot>
);

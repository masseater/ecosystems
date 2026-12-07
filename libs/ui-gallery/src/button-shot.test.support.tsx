import type { ReactNode } from "react";

import { ButtonRow } from "./button-row.test.support.tsx";
import type { ButtonSample } from "./button-row.test.support.tsx";
import { LinkButton } from "./link-button.test.support.tsx";
import { Shot } from "./shot.test.support.tsx";

/**
 * Samples of every button style, from primary to link.
 * @hime5 ui-gallery.test.button-shot.variants
 */
const VARIANTS: readonly ButtonSample[] = [
  { label: "Save" },
  { label: "Draft", variant: "secondary" },
  { label: "Cancel", variant: "outline" },
  { label: "Close", variant: "ghost" },
  { label: "Delete", variant: "destructive" },
  { label: "Details", variant: "link" },
];

/**
 * Samples of every button height plus a disabled one.
 * @hime5 ui-gallery.test.button-shot.sizes
 */
const SIZES: readonly ButtonSample[] = [
  { label: "xs", size: "xs" },
  { label: "sm", size: "sm" },
  { label: "default", size: "default" },
  { label: "lg", size: "lg" },
  { label: "Disabled", disabled: true },
];

/** Screenshot scene showing buttons in every style and size, with a link rendered as a button. */
export const ButtonShot = (): ReactNode => (
  <Shot width="w-160">
    <ButtonRow samples={VARIANTS} />
    <ButtonRow samples={SIZES}>
      <LinkButton />
    </ButtonRow>
  </Shot>
);

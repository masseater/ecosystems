import { Button } from "@r_masseater/react-ui/button";
import type { ReactNode } from "react";

/**
 * Text of the anchor rendered with button styling.
 * @hime5 ui-gallery.test.link-button.label
 */
const LABEL = "Link styled as a button";

/** Anchor rendered through the Button slot so it looks like a button. */
export const LinkButton = (): ReactNode => (
  <Button asChild>
    <a href="#link">{LABEL}</a>
  </Button>
);

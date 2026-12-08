import { Button } from "@r_masseater/react-ui/button";
import type { ReactNode } from "react";

/** @hime5 ui-gallery.test.link-button.label Text of the anchor rendered with button styling. */
const LABEL = "Link styled as a button";

export const LinkButton = (): ReactNode => (
  <Button asChild>
    <a href="#link">{LABEL}</a>
  </Button>
);

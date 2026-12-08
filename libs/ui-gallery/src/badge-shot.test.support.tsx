import { badgeOf } from "@r_masseater/react-ui/badge";
import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { Shot } from "./shot.test.support.tsx";

/**
 * Pill-shaped label component with filled, muted and outlined looks, built for the gallery
 * screenshot.
 */
const Badge = badgeOf({
  base: "inline-flex w-fit shrink-0 items-center rounded-full border border-transparent px-2 py-0.5 text-xs font-bold whitespace-nowrap",
  variants: {
    default: "bg-primary text-primary-foreground",
    secondary: "bg-secondary text-secondary-foreground",
    outline: "border-border text-foreground",
  },
  fallback: "default",
});

/**
 * Labels shown in the badge screenshot, one per look.
 * @hime5 ui-gallery.test.badge-shot.samples
 */
const SAMPLES = [
  { label: "Published", variant: "default" },
  { label: "Draft", variant: "secondary" },
  { label: "Video", variant: "outline" },
] as const;

/** Screenshot scene placing every badge look side by side. */
export const BadgeShot = (): ReactNode => (
  <Shot width="w-160 flex-row">
    {pipe(
      SAMPLES,
      Arr.map(({ label, variant }) => (
        <Badge key={label} variant={variant}>
          {label}
        </Badge>
      )),
    )}
  </Shot>
);

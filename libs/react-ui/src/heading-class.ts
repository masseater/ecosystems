import { cva } from "class-variance-authority";

export const headingVariants = cva("", {
  variants: {
    variant: {
      marked: "font-display flex items-center gap-3 text-xl",
      ruled: "border-border border-b pb-1 font-serif text-lg",
    },
  },
});

export const headingCountVariants = cva("font-sans", {
  variants: {
    variant: {
      marked: "bg-secondary rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums",
      ruled: "text-muted-foreground ms-2 text-xs",
    },
  },
});

/** @hime5 react-ui.heading-class.mark Classes of the rounded bar drawn before a marked heading. */
export const HEADING_MARK_CLASS = "bg-primary h-6 w-1.5 rounded-full";

export type HeadingVariant = "marked" | "ruled";

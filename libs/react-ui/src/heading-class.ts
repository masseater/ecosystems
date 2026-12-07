import { cva } from "class-variance-authority";

/** Class names of a section heading in the marked or ruled style. */
export const headingVariants = cva("", {
  variants: {
    variant: {
      marked: "font-display flex items-center gap-3 text-xl",
      ruled: "border-border border-b pb-1 font-serif text-lg",
    },
  },
});

/** Class names of the count after a heading, a pill when marked and muted text when ruled. */
export const headingCountVariants = cva("font-sans", {
  variants: {
    variant: {
      marked: "bg-secondary rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums",
      ruled: "text-muted-foreground ms-2 text-xs",
    },
  },
});

/**
 * Classes of the rounded bar drawn before a marked heading.
 * @hime5 react-ui.heading-class.mark
 */
export const HEADING_MARK_CLASS = "bg-primary h-6 w-1.5 rounded-full";

/** Styles a section heading can take. */
export type HeadingVariant = "marked" | "ruled";

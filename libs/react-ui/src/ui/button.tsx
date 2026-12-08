import type { VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

import { buttonVariants } from "#/button-variants.ts";
import { cn } from "#/cn.ts";

/**
 * Clickable control styled by variant and size, which can also lend its styling to a child element
 * such as a link.
 */
export const Button = ({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: ComponentProps<"button"> &
  Readonly<VariantProps<typeof buttonVariants>> &
  Readonly<{ asChild?: boolean }>): ReactNode => {
  const classes = cn(buttonVariants({ variant, size, className }));
  if (asChild) {
    return (
      <Slot.Root
        data-slot="button"
        data-variant={variant}
        data-size={size}
        className={classes}
        {...props}
      />
    );
  }
  return (
    <button
      type="button"
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={classes}
      {...props}
    />
  );
};

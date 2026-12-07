import { Button } from "@r_masseater/react-ui/button";
import { Array as Arr, pipe } from "effect";
import type { ComponentProps, ReactNode } from "react";

/** One button a gallery story shows, with its caption and the look and state it is drawn in. */
export type ButtonSample = Readonly<{
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  disabled?: boolean;
}>;

/**
 * Lays out sample buttons side by side so a story can compare their variants and sizes at a glance.
 */
export const ButtonRow = ({
  samples,
  children,
}: Readonly<{ samples: readonly ButtonSample[]; children?: ReactNode }>): ReactNode => (
  <div className="flex flex-wrap items-center gap-3">
    {pipe(
      samples,
      Arr.map(({ label, variant, size, disabled }) => (
        <Button key={label} variant={variant} size={size} disabled={disabled}>
          {label}
        </Button>
      )),
    )}
    {children}
  </div>
);

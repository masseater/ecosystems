import { Button } from "@r_masseater/react-ui/button";
import { Array as Arr, pipe } from "effect";
import type { ComponentProps, ReactNode } from "react";

/** @hime5 ui-gallery.test.button-row.button-sample */
export type ButtonSample = Readonly<{
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  disabled?: boolean;
}>;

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

import type { VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "#/cn.ts";
import { tableHeadVariants } from "#/table-class.ts";

/** Column header cell of a shared table in one of the header styles. */
export const TableHead = ({
  className,
  variant,
  ...props
}: ComponentProps<"th"> & Readonly<VariantProps<typeof tableHeadVariants>>): ReactNode => (
  <th data-slot="table-head" className={cn(tableHeadVariants({ variant }), className)} {...props} />
);

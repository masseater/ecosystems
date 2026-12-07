import type { ComponentProps, ReactNode } from "react";

import { cn } from "#/cn.ts";
import { TABLE_CAPTION_CLASS } from "#/table-class.ts";

/** Caption of a shared table in muted small text. */
export const TableCaption = ({ className, ...props }: ComponentProps<"caption">): ReactNode => (
  <caption data-slot="table-caption" className={cn(TABLE_CAPTION_CLASS, className)} {...props} />
);

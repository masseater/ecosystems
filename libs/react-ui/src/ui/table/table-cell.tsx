import type { ComponentProps, ReactNode } from "react";

import { cn } from "#/cn.ts";
import { TABLE_CELL_CLASS } from "#/table-class.ts";

/** Data cell of a shared table with the common padding and alignment. */
export const TableCell = ({ className, ...props }: ComponentProps<"td">): ReactNode => (
  <td data-slot="table-cell" className={cn(TABLE_CELL_CLASS, className)} {...props} />
);

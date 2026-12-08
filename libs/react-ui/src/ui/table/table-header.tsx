import type { ComponentProps, ReactNode } from "react";

import { cn } from "#/cn.ts";
import { TABLE_HEADER_CLASS } from "#/table-class.ts";

/** Thead section of a shared table, drawing a rule under its rows. */
export const TableHeader = ({ className, ...props }: ComponentProps<"thead">): ReactNode => (
  <thead data-slot="table-header" className={cn(TABLE_HEADER_CLASS, className)} {...props} />
);

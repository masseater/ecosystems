import type { ComponentProps, ReactNode } from "react";

import { cn } from "#/cn.ts";
import { TABLE_BODY_CLASS } from "#/table-class.ts";

/** Tbody section of a shared table. */
export const TableBody = ({ className, ...props }: ComponentProps<"tbody">): ReactNode => (
  <tbody data-slot="table-body" className={cn(TABLE_BODY_CLASS, className)} {...props} />
);

import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import type { TableHeadVariant } from "#/table-class.ts";
import { TableHead } from "#/ui/table/table-head.tsx";
import { TableHeader } from "#/ui/table/table-header.tsx";
import { TableRow } from "#/ui/table/table-row.tsx";

/** One column's label, optional React key and optional classes. */
export type ColumnHeading = Readonly<{ key?: string; label: string; className?: string }>;

/** Header row built from a list of column labels, each marked as a column header. */
export const ColumnHeadings = ({
  columns,
  variant,
}: Readonly<{
  columns: readonly ColumnHeading[];
  variant?: TableHeadVariant;
}>): ReactNode => (
  <TableHeader>
    <TableRow>
      {pipe(
        columns,
        Arr.map(({ key, label, className }) => (
          <TableHead key={key ?? label} scope="col" variant={variant} className={className}>
            {label}
          </TableHead>
        )),
      )}
    </TableRow>
  </TableHeader>
);

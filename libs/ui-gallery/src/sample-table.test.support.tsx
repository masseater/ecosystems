import { ColumnHeadings, Table, TableBody } from "@r_masseater/react-ui/table";
import type { TableHeadVariant } from "@r_masseater/react-ui/table";
import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { SampleRow } from "./sample-row.test.support.tsx";
import type { Sample } from "./sample-row.test.support.tsx";

/**
 * Column headings of the gallery table, with the count right-aligned.
 * @hime5 ui-gallery.test.sample-table.columns
 */
const COLUMNS = [{ label: "Name" }, { label: "Kind" }, { label: "Count", className: "text-right" }];

/**
 * Example component rows filling the gallery table.
 * @hime5 ui-gallery.test.sample-table.rows
 */
const ROWS: readonly Sample[] = [
  { name: "Button", kind: "Action", count: "71" },
  { name: "Badge", kind: "Label", count: "2" },
  { name: "Table", kind: "Data", count: "20" },
];

/** Gallery table showing example rows under headings of one head variant. */
export const SampleTable = ({ variant }: Readonly<{ variant: TableHeadVariant }>): ReactNode => (
  <Table label={`variant="${variant}"`}>
    <ColumnHeadings columns={COLUMNS} variant={variant} />
    <TableBody>
      {pipe(
        ROWS,
        Arr.map((sample) => <SampleRow key={sample.name} sample={sample} />),
      )}
    </TableBody>
  </Table>
);

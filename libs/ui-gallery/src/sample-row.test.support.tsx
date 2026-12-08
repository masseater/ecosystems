import { TableCell, TableRow } from "@r_masseater/react-ui/table";
import type { ReactNode } from "react";

/** @hime5 ui-gallery.test.sample-row.sample */
export type Sample = Readonly<{ name: string; kind: string; count: string }>;

export const SampleRow = ({ sample }: Readonly<{ sample: Sample }>): ReactNode => (
  <TableRow>
    <TableCell>{sample.name}</TableCell>
    <TableCell>{sample.kind}</TableCell>
    <TableCell className="text-right">{sample.count}</TableCell>
  </TableRow>
);

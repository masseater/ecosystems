import { TableCell, TableRow } from "@r_masseater/react-ui/table";
import type { ReactNode } from "react";

/** Example component shown in one gallery table row. */
export type Sample = Readonly<{ name: string; kind: string; count: string }>;

/** Gallery table row showing an example component's name, kind and count. */
export const SampleRow = ({ sample }: Readonly<{ sample: Sample }>): ReactNode => (
  <TableRow>
    <TableCell>{sample.name}</TableCell>
    <TableCell>{sample.kind}</TableCell>
    <TableCell className="text-right">{sample.count}</TableCell>
  </TableRow>
);

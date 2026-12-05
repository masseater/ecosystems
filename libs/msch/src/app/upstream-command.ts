import { Command } from "effect/cli";

import { undecidedUpdates } from "#/features/check-upstream-updates/index.ts";

import { lookupReport } from "./lookup-report.ts";

interface RowType {
  readonly file: string;
  readonly line: number;
  readonly upstream: string;
  readonly reviewed: string;
  readonly outcome: "undecided" | "unchecked";
  readonly detail: string;
}

const VERDICTS: Readonly<Record<RowType["outcome"], string>> = {
  undecided:
    "has changes nobody decided on. Read them, then set reviewed, verdict and reason of the record.",
  unchecked: "could not be checked. Check it by hand or rerun where the lookup is reachable.",
};

const describeRow = (row: RowType): string =>
  `${row.file}:${String(row.line)} upstream ${row.upstream} after ${row.reviewed}: ${row.detail}. It ${VERDICTS[row.outcome]}`;

/** @internal */
export const upstreamCommand = Command.make("upstream", {}, () =>
  lookupReport({
    rows: undecidedUpdates,
    describe: describeRow,
  }),
).pipe(
  Command.withDescription(
    "Reports an upstream of a reimplementation that released since its verdict",
  ),
);

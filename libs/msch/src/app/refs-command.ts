import { Command } from "effect/cli";

import { unresolvedReferences } from "#/features/check-references/index.ts";

import { lookupReport } from "./lookup-report.ts";

interface RowType {
  readonly file: string;
  readonly line: number;
  readonly reference: string;
  readonly outcome: "broken" | "unchecked";
  readonly reason: string;
}

const VERDICTS: Readonly<Record<RowType["outcome"], string>> = {
  broken: "is stale:",
  unchecked: "could not be checked:",
};

const describeRow = (row: RowType): string =>
  `${row.file}:${String(row.line)} ${row.reference} ${VERDICTS[row.outcome]} ${row.reason}`;

/** @internal */
export const refsCommand = Command.make("refs", {}, () =>
  lookupReport({
    rows: unresolvedReferences,
    describe: describeRow,
  }),
).pipe(Command.withDescription("Reports github: and npm: reference links whose target is gone"));

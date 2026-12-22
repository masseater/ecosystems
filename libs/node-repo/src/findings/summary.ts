import { Array as Arr, Option, pipe } from "effect";

import type { Inspection } from "./finding.ts";

const subjectOf = ({ files, commits }: Inspection): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(files),
    Option.map((count) => `${String(count)} ファイルを`),
    Option.orElse(() =>
      pipe(
        Option.fromUndefinedOr(commits),
        Option.map((count) => `${String(count)} コミットを`),
      ),
    ),
  );

const rulesOf = ({ rules }: Inspection): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(rules),
    Option.map((count) => `${String(count)} 個のルールで`),
  );

const resultOf = ({ findings }: Inspection): string =>
  Arr.match(findings, {
    onEmpty: () => "検査して、指摘は無い",
    onNonEmpty: (all) => `検査して、指摘が ${String(all.length)} 件`,
  });

/** @internal */
export const summaryOf = (name: string, inspection: Inspection): string =>
  pipe(
    [
      Option.some(`${name}:`),
      subjectOf(inspection),
      rulesOf(inspection),
      Option.some(resultOf(inspection)),
    ],
    Arr.getSomes,
    Arr.join(" "),
  );

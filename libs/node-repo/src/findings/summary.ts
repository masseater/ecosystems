import { Array as Arr, Option, pipe } from "effect";

import type { Inspection } from "./finding.ts";

const counted = (count: number | undefined, unit: string): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(count),
    Option.map((number) => `${String(number)} ${unit}`),
  );

const subjectOf = ({ files, commits, packages }: Inspection): Option.Option<string> =>
  Option.firstSomeOf([
    counted(files, "ファイルを"),
    counted(commits, "コミットを"),
    counted(packages, "パッケージを"),
  ]);

const scopeOf = (inspection: Inspection): string =>
  pipe(
    [subjectOf(inspection), counted(inspection.rules, "個のルールで")],
    Arr.getSomes,
    Arr.join(" "),
  );

const resultOf = ({ findings }: Inspection): string =>
  Arr.match(findings, {
    onEmpty: () => "検査して、指摘は無い",
    onNonEmpty: (all) => `検査して、指摘が ${String(all.length)} 件`,
  });

/** @internal */
export const summaryOf = (name: string, inspection: Inspection): string =>
  `${name}: ${scopeOf(inspection)}${resultOf(inspection)}`;

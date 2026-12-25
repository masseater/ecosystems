import { Array as Arr, Predicate, pipe } from "effect";

/**
 * @hime5 node-repo.findings.finding.finding
 * @internal
 */
export interface Finding {
  readonly rule: string;
  readonly file: string;
  readonly line?: number | undefined;
  readonly column?: number | undefined;
  readonly length?: number | undefined;
  readonly excerpt?: string | undefined;
  readonly message: string;
}

/**
 * @hime5 node-repo.findings.finding.inspection
 * @internal
 */
export interface Inspection {
  readonly findings: readonly Finding[];
  readonly files?: number | undefined;
  readonly commits?: number | undefined;
  readonly packages?: number | undefined;
  readonly rules?: number | undefined;
}

/** @internal */
export const placeOf = ({ file, line, column }: Finding): string =>
  pipe([file, line, column], Arr.filter(Predicate.isNotUndefined), Arr.map(String), Arr.join(":"));

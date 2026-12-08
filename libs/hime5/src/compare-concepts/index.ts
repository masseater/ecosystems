export {
  CompareReportJson,
  CompareReportSchema,
  CompareSourceSchema,
  ComparedConceptRefSchema,
  DuplicateConceptSchema,
  MatchKindSchema,
  ShapeMatchPairSchema,
  ValueMatchPairSchema,
  compareConceptFiles,
  compareConceptReports,
} from "./compare.ts";
export type {
  CompareReport,
  CompareSource,
  ComparedConceptRef,
  DuplicateConcept,
  LabeledReport,
  MatchKind,
  ShapeMatchPair,
  ValueMatchPair,
} from "./compare.ts";
export { encodeCompareReportJson, formatCompareReport } from "./format.ts";

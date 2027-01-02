export {
  clausesOf,
  isCommaUnit,
  isContent,
  isMorpheme,
  isTrailingUnit,
  unitsOf,
} from "./clauses.ts";
export {
  SENTENCE_TERMINATORS,
  UNKNOWN,
  blockSentences,
  isComma,
  isSpace,
  isSymbol,
  isTrailingSymbol,
} from "./sentences.ts";
export { proseRule } from "./prose-rule.ts";
export { reporterOf } from "./report.ts";
export type { Unit } from "./clauses.ts";
export type { Inline, Search, TokenizedSentence, Word } from "./sentences.ts";

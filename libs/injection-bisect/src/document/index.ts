export { NO_DECODED, decodedTextIn } from "./decoded.ts";
export { gathered, leftoverGapsIn, placedIn, splitOver, wordyGapsIn } from "./gaps.ts";
export type { Document, Parser, Reader, Span, Unreadable } from "./parser.ts";
export { DEFAULT_PARSERS, htmlParser, parsersWith } from "./parse-formats/index.ts";
export { partsOf, unlocatedSpan } from "./parts.ts";
export type { Part } from "./parts.ts";
export { ReadError, readErrorOf } from "./read-error.ts";
export { joinRegions } from "./region.ts";
export type { Region } from "./region.ts";
export { removeRegions } from "./remove.ts";
export { AUTO } from "./auto.ts";
export {
  isNamed,
  plainParser,
  segmenterOf,
  segmenterWithDecodedOf,
  sentencesOf,
} from "./segment.ts";
export {
  UNREADABLE_BINARY,
  called,
  isBinary,
  itself,
  partsInside,
  withUnreadable,
} from "./unreadable.ts";

import { Array as Arr } from "effect";

import type { Detection } from "./detect.ts";

/**
 * Final verdict on a document: a detection status, or unreadable when it looked clean only because
 * parts could not be read.
 */
export type Outcome = Detection["status"] | "unreadable";

/**
 * Reports a clean detection as unreadable when parts of the document could not be read, so a
 * skipped section is not taken as safe.
 */
export const outcomeOf = ({ status, unreadable = [] }: Detection): Outcome => {
  if (status === "clean" && Arr.isReadonlyArrayNonEmpty(unreadable)) {
    return "unreadable";
  }
  return status;
};

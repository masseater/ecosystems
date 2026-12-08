import { Array as Arr } from "effect";

import type { Bar, Song as SongNode } from "#generated/langium/ast.ts";

import { typeProblemsOf } from "./check.ts";
import { runSong } from "./evaluate.ts";
import type { Compiled, From } from "./problem.ts";

/**
 * Evaluates a song's code into bars after checking its types, stopping before evaluation when a
 * type problem is found.
 */
export const programOf: From<SongNode, Compiled<readonly Bar[]>> = (song) => {
  const typeProblems = typeProblemsOf(song);
  if (Arr.isReadonlyArrayNonEmpty(typeProblems)) {
    return { value: [], problems: typeProblems };
  }
  return runSong(song);
};

import { Option, Predicate } from "effect";

import type { YamlNode } from "#/config/index.ts";
import type { Strategy } from "#/presets/workflow/job-types.ts";

import { foldEntries, rejecting, setters } from "./fold.ts";
import type { Entry } from "./mapping.ts";
import { section } from "./mapping.ts";
import { parseMatrix } from "./matrix.ts";
import { parseBool, parseInteger } from "./scalar.ts";
import type { Sink } from "./sink.ts";

/**
 * Bound max-parallel must exceed, since a matrix that runs no jobs at once never finishes.
 * @hime5 fu4.strategy.zero
 */
const ZERO = 0;

/** Reads max-parallel and reports a literal value that is not positive. */
const maxParallel =
  (sink: Sink) =>
  (entry: Entry): ReturnType<ReturnType<typeof parseInteger>> => {
    const parsed = parseInteger(sink)(entry.value);
    if (
      Option.isSome(parsed) &&
      Predicate.isUndefined(parsed.value.expression) &&
      parsed.value.value <= ZERO
    ) {
      sink.error(
        entry.value,
        `value at "max-parallel" must be greater than zero: ${String(parsed.value.value)}`,
      );
    }
    return parsed;
  };

/** Reads a job's strategy section: its matrix, fail-fast and max-parallel. */
export const parseStrategy =
  (sink: Sink) =>
  (node: YamlNode): Strategy => {
    const { setSome } = setters<Strategy>();
    return foldEntries<Strategy>({
      entries: section(sink)("strategy", node),
      initial: {},
      handlers: [
        [
          "matrix",
          setSome("matrix", (entry) => Option.some(parseMatrix(sink)(entry.key, entry.value))),
        ],
        ["fail-fast", setSome("failFast", (entry) => parseBool(sink)(entry.value))],
        ["max-parallel", setSome("maxParallel", maxParallel(sink))],
      ],
      unknown: rejecting({
        sink,
        section: "strategy",
        expected: ["matrix", "fail-fast", "max-parallel"],
      }),
    });
  };

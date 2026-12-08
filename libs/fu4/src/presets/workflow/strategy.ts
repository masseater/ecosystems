import { Option, Predicate } from "effect";

import type { YamlNode } from "#/config/index.ts";
import type { Strategy } from "#/presets/workflow/job-types.ts";

import { foldEntries, rejecting, setters } from "./fold.ts";
import type { Entry } from "./mapping.ts";
import { section } from "./mapping.ts";
import { parseMatrix } from "./matrix.ts";
import { parseBool, parseInteger } from "./scalar.ts";
import type { Sink } from "./sink.ts";

/** @hime5 fu4.strategy.zero Bound max-parallel must exceed, since a matrix that runs no jobs at once never finishes. */
const ZERO = 0;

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

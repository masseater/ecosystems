import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import type { Exec, Step } from "#/presets/workflow/job-types.ts";

import { execAction, execRun } from "./exec.ts";
import { foldEntries, keep, setters } from "./fold.ts";
import type { Handler, Handlers } from "./fold.ts";
import { parseMapping } from "./mapping.ts";
import type { Entry } from "./mapping.ts";
import { parseBool, parseString, parseTimeoutMinutes } from "./scalar.ts";
import { parseEnv } from "./sections.ts";
import { checkSequence } from "./sequence.ts";
import type { Sink } from "./sink.ts";

/** Kind of step, decided by whether it has run or uses and whether uses names a Docker image. */
type Shape = "unknown" | "action" | "docker" | "run";

/** A step being read together with the kind it has turned out to be so far. */
interface StepState {
  readonly step: Step;
  readonly shape: Shape;
}

/** Adapts a handler for step fields to one that also carries the step kind. */
const lift =
  (handler: Handler<Step>): Handler<StepState> =>
  (state, entry) => ({ ...state, step: handler(state.step, entry) });

/** Marks a step with uses as a Docker or action step from its reference. */
const usesShape: Handler<StepState> = (state, entry) => {
  if (Str.startsWith("docker://")(entry.value.value)) {
    return { ...state, shape: "docker" };
  }
  return { ...state, shape: "action" };
};

/** Marks a step with run as a script step. */
const runShape: Handler<StepState> = (state) => ({ ...state, shape: "run" });

/** Readers for the keys a step may have. */
const stepHandlers = (sink: Sink): Handlers<StepState> => {
  const { set, setSome } = setters<Step>();
  const text =
    (allowEmpty: boolean) =>
    (entry: Entry): NonNullable<Step["name"]> =>
      parseString(sink)(entry.value, allowEmpty);
  return [
    ["id", lift(set("id", text(false)))],
    ["if", lift(set("condition", text(false)))],
    ["name", lift(set("name", text(true)))],
    ["env", lift(set("env", (entry) => parseEnv(sink)(entry.value)))],
    [
      "continue-on-error",
      lift(setSome("continueOnError", (entry) => parseBool(sink)(entry.value))),
    ],
    [
      "timeout-minutes",
      lift(setSome("timeoutMinutes", (entry) => parseTimeoutMinutes(sink)(entry.value))),
    ],
    ["uses", usesShape],
    ["run", runShape],
  ];
};

/** Reads what a step executes, a script or an action, from its kind. */
const execOf =
  (sink: Sink) =>
  (shape: Shape, entries: readonly Entry[]): Option.Option<Exec> => {
    if (shape === "run") {
      return Option.some(execRun(sink)(entries));
    }
    if (shape === "unknown") {
      return Option.none();
    }
    return Option.some(execAction(sink)(entries, shape === "docker"));
  };

/** Reads one step, reporting one that neither runs a script nor uses an action. */
const parseStep =
  (sink: Sink) =>
  (node: YamlNode): Step => {
    const entries = parseMapping(sink)({
      place: 'element of "steps" section',
      node,
      allowEmpty: false,
      caseSensitive: true,
    });
    const state = foldEntries<StepState>({
      entries,
      initial: { step: {}, shape: "unknown" },
      handlers: stepHandlers(sink),
      unknown: keep,
    });
    if (state.shape === "unknown") {
      sink.error(node, 'step must run script with "run" section or run action with "uses" section');
    }
    return Option.match(execOf(sink)(state.shape, entries), {
      onNone: () => state.step,
      onSome: (exec): Step => ({ ...state.step, exec }),
    });
  };

/** Reads a job's steps, which must be a non-empty list. */
export const parseSteps =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<readonly Step[]> => {
    if (!checkSequence(sink)({ section: "steps", node, allowEmpty: false })) {
      return Option.none();
    }
    return Option.some(
      pipe(
        node.children,
        Arr.map((child) => parseStep(sink)(child)),
      ),
    );
  };

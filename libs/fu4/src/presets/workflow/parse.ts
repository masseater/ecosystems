import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Source, YamlNode } from "#/config/index.ts";
import type { Workflow } from "#/presets/workflow/job-types.ts";

import { foldEntries, rejecting, setters } from "./fold.ts";
import { parseJob } from "./job.ts";
import { caselessSection, entryRecord, section } from "./mapping.ts";
import { parseEvents } from "./on.ts";
import { parseString } from "./scalar.ts";
import { parseConcurrency, parseDefaults, parseEnv, parsePermissions } from "./sections.ts";
import { reportMissing } from "./sink.ts";
import type { Sink } from "./sink.ts";

/** @hime5 fu4.workflow.parse.workflow-keys Top-level keys a workflow file may have, listed in the error for an unknown key. */
const WORKFLOW_KEYS = [
  "name",
  "run-name",
  "on",
  "permissions",
  "env",
  "defaults",
  "concurrency",
  "jobs",
];

/** @hime5 fu4.workflow.parse.first Line and column of the error reported for an empty workflow file. */
const FIRST = 1;

/** @hime5 fu4.workflow.parse.empty-workflow Workflow with nothing in it, the starting point of parsing and the result for an empty file. */
export const EMPTY_WORKFLOW: Workflow = {};

const parseRoot =
  (sink: Sink) =>
  (root: YamlNode): Workflow => {
    const { set, setSome } = setters<Workflow>();
    const workflow = foldEntries<Workflow>({
      entries: section(sink)("workflow", root),
      initial: EMPTY_WORKFLOW,
      handlers: [
        ["name", set("name", (entry) => parseString(sink)(entry.value, true))],
        ["on", setSome("on", (entry) => parseEvents(sink)(entry.value))],
        ["permissions", set("permissions", (entry) => parsePermissions(sink)(entry.value))],
        ["env", set("env", (entry) => parseEnv(sink)(entry.value))],
        ["defaults", set("defaults", (entry) => parseDefaults(sink)(entry.value))],
        [
          "concurrency",
          set("concurrency", (entry) => parseConcurrency(sink)(entry.key, entry.value)),
        ],
        [
          "jobs",
          set("jobs", (entry) =>
            entryRecord((job) => parseJob(sink)(job.key, job.value))(
              caselessSection(sink)("jobs", entry.value),
            ),
          ),
        ],
        ["run-name", set("runName", (entry) => parseString(sink)(entry.value, false))],
      ],
      unknown: rejecting({ sink, section: "workflow", expected: WORKFLOW_KEYS }),
    });
    reportMissing(sink)(workflow.on, root, '"on" section is missing in workflow');
    reportMissing(sink)(workflow.jobs, root, '"jobs" section is missing in workflow');
    return workflow;
  };

export const parseWorkflow =
  (sink: Sink) =>
  (source: Source): Option.Option<Workflow> => {
    for (const problem of source.errors) {
      sink.error(problem, problem.message);
    }
    const root = Option.fromNullishOr(source.yaml);
    if (Option.isSome(root)) {
      return Option.some(parseRoot(sink)(root.value));
    }
    if (
      pipe(
        source.errors,
        Arr.some((problem) => Str.startsWith("could not parse")(problem.message)),
      )
    ) {
      return Option.none();
    }
    sink.error({ line: FIRST, column: FIRST }, "workflow is empty");
    return Option.some(EMPTY_WORKFLOW);
  };

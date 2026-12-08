import { Array as Arr, Option, Result, pipe } from "effect";

import type {
  DispatchInputType,
  EventBody,
  Trigger,
  WorkflowCallEvent,
  WorkflowDispatchEvent,
} from "#/presets/audit-workflows/workflow-model.ts";
import { isNull } from "#/presets/yaml/index.ts";

import { envValue } from "./common.ts";
import {
  boolean,
  defaulted,
  nullDefaulted,
  literal,
  map,
  nodeAt,
  optional,
  record,
  required,
  sequence,
  string,
  struct,
  untagged,
  unit,
} from "./decode.ts";
import type { Decoder, Fields } from "./decode.ts";
import { noStrings, strings } from "./workflow-shared.ts";

/**
 * Workflow events that may be named alone in on, as a scalar or in a list.
 * @hime5 fu4.trigger-decode.bare-events
 */
const BARE_EVENTS = [
  "branch_protection_rule",
  "check_run",
  "check_suite",
  "create",
  "delete",
  "deployment",
  "deployment_status",
  "discussion",
  "discussion_comment",
  "fork",
  "gollum",
  "image_version",
  "issue_comment",
  "issues",
  "label",
  "merge_group",
  "milestone",
  "page_build",
  "project",
  "project_card",
  "project_column",
  "public",
  "pull_request",
  "pull_request_review",
  "pull_request_review_comment",
  "pull_request_target",
  "push",
  "registry_package",
  "release",
  "repository_dispatch",
  "status",
  "watch",
  "workflow_call",
  "workflow_dispatch",
  "workflow_run",
] as const;

/**
 * Every event key recognized in an on mapping, including schedule, which needs a body.
 * @hime5 fu4.trigger-decode.events
 */
const EVENTS = new Set<string>([...BARE_EVENTS, "schedule"]);

/** Decodes the activity types an event is filtered to, none when absent. */
const typesOf: Decoder<readonly string[]> = struct((fields) =>
  defaulted("types")(strings)(noStrings)(fields),
);

/** Decoder for events whose body only filters by activity types. */
const genericBody: Decoder<readonly string[]> = typesOf;

/** Decoder of a list of strings. */
const sequenceString = sequence(string);

/** Validates an image_version event body, which must name images and versions. */
const imageVersion: Decoder<readonly string[]> = struct((fields) =>
  Result.map(
    Result.all([
      required("names")(sequenceString)(fields),
      required("versions")(sequenceString)(fields),
    ]),
    noStrings,
  ),
);

/** Validates a workflow_run body, which must name the workflows it follows, and reads its types. */
const workflowRun: Decoder<readonly string[]> = struct((fields) =>
  Result.flatMap(required("workflows")(sequence(string))(fields), () => typesOf(fields.node)),
);

/** Validates a schedule body, a list of cron expressions with optional time zones. */
const cron: Decoder<readonly string[]> = map(
  sequence(
    struct((fields) =>
      Result.all([required("cron")(string)(fields), optional("timezone")(string)(fields)]),
    ),
  ),
)(noStrings);

/**
 * Reads the description and required flag shared by call inputs, call secrets and dispatch inputs.
 */
const described = (
  fields: Fields,
): Result.Result<readonly [Option.Option<string>, boolean], string> =>
  Result.all([
    optional("description")(string)(fields),
    defaulted("required")(boolean)(() => false)(fields),
  ]);

/** Decodes one input of a reusable workflow into its declared type. */
const callInput = struct((fields) =>
  Result.gen(function* decode() {
    yield* described(fields);
    const type = yield* required("type")(literal(["boolean", "number", "string"]))(fields);
    return type;
  }),
);

/** Decodes one output of a reusable workflow into the expression giving its value. */
const callOutput = struct((fields) =>
  Result.gen(function* decode() {
    yield* optional("description")(string)(fields);
    const value = yield* required("value")(string)(fields);
    return value;
  }),
);

/** Validates one secret declared by a reusable workflow. */
const callSecret = struct(described);

/** Decodes an empty YAML value as true, for secrets declared without settings. */
export const nullAsTrue = map(unit)(() => true);

/** Decodes a secret declared with settings as true after validating them. */
const secretAsTrue = map(callSecret)(() => true);

/** Decodes the secrets a reusable workflow declares, by name. */
const callSecrets = record(untagged<boolean>(nullAsTrue, secretAsTrue));

/** Decodes the inputs a reusable workflow declares, by name. */
const callInputs = record(callInput);

/** Decodes the outputs a reusable workflow declares, by name. */
const callOutputs = record(callOutput);

/** Default for missing inputs, outputs or secrets: none declared. */
const emptyMap = <Key, Value>(): ReadonlyMap<Key, Value> => new Map();

/** Decodes the workflow_call body: the interface a reusable workflow exposes to its callers. */
const workflowCall: Decoder<WorkflowCallEvent> = struct((fields) =>
  Result.gen(function* decode() {
    const inputs = yield* defaulted("inputs")(callInputs)(emptyMap)(fields);
    const outputs = yield* defaulted("outputs")(callOutputs)(emptyMap)(fields);
    const secrets = yield* defaulted("secrets")(callSecrets)(emptyMap)(fields);
    return { inputs, outputs, secrets: [...secrets.keys()] };
  }),
);

/** Decodes one manual dispatch input into its type, string when not stated. */
const dispatchInput = struct((fields) =>
  Result.gen(function* decode() {
    yield* described(fields);
    const type = yield* defaulted("type")(
      literal(["boolean", "choice", "environment", "number", "string"]),
    )((): DispatchInputType => "string")(fields);
    yield* defaulted("options")(sequence(envValue))(() => [])(fields);
    return type;
  }),
);

/** Decodes the workflow_dispatch body with the inputs offered when run by hand. */
const workflowDispatch: Decoder<WorkflowDispatchEvent> = struct((fields) =>
  Result.map(nullDefaulted("inputs")(record(dispatchInput))(() => new Map())(fields), (inputs) => ({
    inputs,
  })),
);

/**
 * Body validators for events whose settings go beyond activity types.
 * @hime5 fu4.trigger-decode.event-bodies
 */
const BODIES: Readonly<Record<string, Decoder<readonly string[]>>> = {
  image_version: imageVersion,
  workflow_run: workflowRun,
  schedule: cron,
  workflow_call: map(workflowCall)(noStrings),
  workflow_dispatch: map(workflowDispatch)(noStrings),
};

/** Decodes the settings under one event, an empty value meaning the defaults. */
const eventBody =
  (name: string): Decoder<EventBody> =>
  (node) => {
    if (isNull(node)) {
      return Result.succeed({ type: "default" });
    }
    const decoder = Option.getOrElse(Option.fromNullishOr(BODIES[name]), () => genericBody);
    return Result.map(decoder(node), (types) => ({ type: "body", node, types }));
  };

/** Decodes the body of a named event from the on mapping. */
const namedBody =
  (fields: Fields) =>
  (name: string): Result.Result<readonly [string, EventBody], string> =>
    pipe(
      Result.fromOption(nodeAt(fields)(name), () => `missing field \`${name}\``),
      Result.flatMap(eventBody(name)),
      Result.map((body) => [name, body] as const),
    );

/** Decodes every recognized event of an on mapping. */
const eventsOf = (
  fields: Fields,
): Result.Result<readonly (readonly [string, EventBody])[], string> =>
  pipe(
    Arr.fromIterable(fields.entries.keys()),
    Arr.filter((name) => EVENTS.has(name)),
    Arr.map(namedBody(fields)),
    Result.all,
  );

/** Decodes an on written as a mapping of events, keeping the call and dispatch interfaces. */
const mappingTrigger: Decoder<Trigger> = struct((fields) =>
  pipe(
    eventsOf(fields),
    Result.flatMap((events) =>
      Result.gen(function* decode() {
        const call = yield* optional("workflow_call")(workflowCall)(fields);
        const dispatch = yield* optional("workflow_dispatch")(workflowDispatch)(fields);
        return {
          events: new Map(events),
          syntax: { type: "mapping" },
          workflowCall: call,
          workflowDispatch: dispatch,
        };
      }),
    ),
  ),
);

/** Decoder of an event name allowed without a body. */
const bareEvent = literal(BARE_EVENTS);

/** Builds triggers for events named without settings, all with default bodies. */
const bareTrigger = (names: readonly string[], syntax: Trigger["syntax"]): Trigger => ({
  events: new Map(
    pipe(
      names,
      Arr.map((name) => [name, { type: "default" } as const]),
    ),
  ),
  syntax,
  workflowCall: Option.none(),
  workflowDispatch: Option.none(),
});

/**
 * Gives empty call and dispatch interfaces when an event list names workflow_call or
 * workflow_dispatch.
 */
const defaultCall = (
  names: readonly string[],
): Pick<Trigger, "workflowCall" | "workflowDispatch"> => ({
  workflowCall: Option.liftPredicate({ inputs: new Map(), outputs: new Map(), secrets: [] }, () =>
    names.includes("workflow_call"),
  ),
  workflowDispatch: Option.liftPredicate({ inputs: new Map() }, () =>
    names.includes("workflow_dispatch"),
  ),
});

/** Decodes a workflow's on field, written as one event, a list of events or a mapping. */
export const trigger: Decoder<Trigger> = untagged<Trigger>(
  mappingTrigger,
  map(bareEvent)((name) => ({
    ...bareTrigger([name], { type: "scalar" }),
    ...defaultCall([name]),
  })),
  map(sequence(bareEvent))((names) => ({
    ...bareTrigger(names, { type: "sequence", events: names }),
    ...defaultCall(names),
  })),
);

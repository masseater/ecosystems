import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import { ANY, BOOL, NUMBER, STRING, describe, strict } from "#/presets/expression/index.ts";
import type { ExprType, ObjectType } from "#/presets/expression/index.ts";
import { quote } from "#/presets/text/index.ts";
import { isExpressionAssigned } from "#/presets/workflow/index.ts";
import type {
  CallEventInput,
  DispatchInputType,
  Event,
  EventFilter,
  WorkflowCallEvent,
  WebhookEvent,
  WorkflowDispatchEvent,
} from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { CALL_TYPES } from "./call-input.ts";
import type { ExprEnv } from "./env.ts";
import { checkBool, checkString, checkStrings } from "./strings.ts";
import type { Maybe } from "./strings.ts";

/**
 * Count of embedded expressions a workflow_call input default must hold for its type to be
 * compared.
 * @hime5 fu4.check-workflows-events.single-expression
 */
const SINGLE = 1;

/**
 * Expression type each workflow_dispatch input kind exposes through the github.event.inputs
 * context.
 * @hime5 fu4.check-workflows-events.dispatch-types
 */
const DISPATCH_TYPES: Readonly<Record<DispatchInputType, ExprType>> = {
  boolean: BOOL,
  number: NUMBER,
  string: STRING,
  choice: STRING,
  environment: STRING,
  none: ANY,
};

/**
 * Names of the expression types a workflow_call input default of a boolean or number kind must
 * have.
 * @hime5 fu4.check-workflows-events.expected-default-types
 */
const EXPECTED: Readonly<Record<string, string>> = { boolean: "bool", number: "number" };

/** Context types the triggers declare for inputs, dispatch inputs and secrets. */
export interface EventVars {
  readonly inputs: Option.Option<ObjectType>;
  readonly dispatchInputs: Option.Option<ObjectType>;
  readonly secrets: Option.Option<ObjectType>;
}

/**
 * Event context before any trigger declares inputs or secrets.
 * @hime5 fu4.check-workflows-events.no-vars
 */
const NO_VARS: EventVars = {
  inputs: Option.none(),
  dispatchInputs: Option.none(),
  secrets: Option.none(),
};

/** Extends an expression environment with the contexts the triggers declared. */
export const withEventVars =
  (env: ExprEnv) =>
  (vars: EventVars): ExprEnv => ({
    ...env,
    vars: () => ({ ...env.vars(), ...vars }),
  });

/** Expression type a workflow_call input exposes, or any when its kind is invalid. */
const callType = (input: CallEventInput): ExprType => {
  if (input.kind === "invalid") {
    return ANY;
  }
  return CALL_TYPES[input.kind];
};

/**
 * Reports a workflow_call input default expression whose type does not match the input's declared
 * kind.
 */
const checkCallDefault = (env: ExprEnv, input: CallEventInput): void => {
  const typed = checkString(env)(input.default, "on.workflow_call.inputs.<inputs_id>.default");
  const expected = Rec.get(EXPECTED, input.kind);
  const one = Option.filter(Arr.head(typed), () => typed.length === SINGLE);
  const defaulted = Option.filter(Option.fromNullishOr(input.default), (value) =>
    isExpressionAssigned(value.value),
  );
  for (const [name, found, value] of Option.toArray(Option.all([expected, one, defaulted]))) {
    if (found.type.kind !== "any" && found.type.kind !== callType(input).kind) {
      env.fail(
        value,
        `type of input ${quote(input.name.value)} must be ${name} but found type ${describe(found.type)}`,
      );
    }
  }
};

/**
 * Type-checks workflow_call inputs in order, each seeing the inputs declared before it, and returns
 * the inputs context.
 */
const checkCallInputs = (env: ExprEnv, call: WorkflowCallEvent, current: EventVars): ObjectType => {
  let inputs = strict();
  for (const input of call.inputs) {
    const scoped = withEventVars(env)({ ...current, inputs: Option.some(inputs) });
    checkString(scoped)(input.description, "");
    checkCallDefault(scoped, input);
    inputs = strict(Rec.set(inputs.props, input.id, callType(input)));
  }
  return inputs;
};

/** Type-checks a workflow_call trigger's inputs, secrets and outputs and adds their contexts. */
const checkCallEvent = (env: ExprEnv, call: WorkflowCallEvent, current: EventVars): EventVars => {
  const inputs = checkCallInputs(env, call, current);
  const after = withEventVars(env)({ ...current, inputs: Option.some(inputs) });
  const secrets = Option.map(Option.fromNullishOr(call.secrets), (declared) => {
    for (const secret of Rec.values(declared)) {
      checkString(after)(secret.description, "");
    }
    return strict(
      pipe(
        declared,
        Rec.map(() => STRING),
      ),
    );
  });
  for (const output of Rec.values(call.outputs)) {
    checkString(withEventVars(env)({ ...current, inputs: Option.some(inputs), secrets }))(
      output.description,
      "",
    );
  }
  return {
    ...current,
    inputs: Option.some(inputs),
    secrets: Option.orElse(secrets, () => current.secrets),
  };
};

/** Type-checks a workflow_dispatch trigger's inputs and adds their context. */
const checkDispatchEvent = (
  env: ExprEnv,
  dispatch: WorkflowDispatchEvent,
  current: EventVars,
): EventVars => {
  for (const input of Rec.values(dispatch.inputs)) {
    checkString(env)(input.description, "");
    checkString(env)(input.default, "");
    checkBool(env)(input.required, "");
    checkStrings(env)(input.options, "");
  }
  const dispatchProps = pipe(
    dispatch.inputs,
    Rec.map((input) => DISPATCH_TYPES[input.kind]),
  );
  return {
    ...current,
    dispatchInputs: Option.some(strict(dispatchProps)),
  };
};

/** Gives the patterns of an optional branch, tag or path filter. */
const valuesOf = (filter: Maybe<EventFilter>): readonly Text[] =>
  pipe(
    Option.fromNullishOr(filter),
    Option.map((found) => found.values),
    Option.getOrElse((): readonly Text[] => []),
  );

/**
 * Collects every text of a webhook trigger that may hold expressions: types, filters and workflows.
 */
const webhookTexts = (event: WebhookEvent): readonly Maybe<Text>[] => [
  ...event.types,
  ...pipe(
    [
      event.branches,
      event.branchesIgnore,
      event.tags,
      event.tagsIgnore,
      event.paths,
      event.pathsIgnore,
    ],
    Arr.flatMap(valuesOf),
  ),
  ...event.workflows,
];

/** Collects the texts of any trigger that may hold expressions. */
const textsOf = (event: Event): readonly Maybe<Text>[] => {
  if (event.type === "webhook") {
    return webhookTexts(event);
  }
  if (event.type === "schedule") {
    return pipe(
      event.schedules,
      Arr.flatMap((schedule) => [schedule.cron, schedule.timezone]),
    );
  }
  if (event.type === "repository_dispatch") {
    return event.types;
  }
  if (event.type === "image_version") {
    return [...event.names, ...event.versions];
  }
  return [];
};

/** Type-checks one trigger and returns the contexts it adds. */
const checkEvent = (env: ExprEnv, event: Event, current: EventVars): EventVars => {
  for (const text of textsOf(event)) {
    checkString(env)(text, "");
  }
  if (event.type === "workflow_dispatch") {
    return checkDispatchEvent(env, event, current);
  }
  if (event.type === "workflow_call") {
    return checkCallEvent(env, event, current);
  }
  return current;
};

/** Type-checks every trigger of a workflow and accumulates the contexts they declare for jobs. */
export const checkEvents =
  (env: ExprEnv) =>
  (events: readonly Event[]): EventVars => {
    let vars = NO_VARS;
    for (const event of events) {
      vars = checkEvent(withEventVars(env)(vars), event, vars);
    }
    return vars;
  };

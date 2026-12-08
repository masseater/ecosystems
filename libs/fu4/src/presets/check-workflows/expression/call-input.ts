import { Array as Arr, Option, Record as Rec } from "effect";

import { ANY, BOOL, NUMBER, STRING, assignable, describe } from "#/presets/expression/index.ts";
import type { ExprType } from "#/presets/expression/index.ts";
import { quote } from "#/presets/text/index.ts";
import { isExpressionAssigned } from "#/presets/workflow/index.ts";
import type {
  CallValue,
  WorkflowCall,
  CallInput,
  CallInputKind,
} from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { ExprEnv, Typed } from "./env.ts";
import { literalType } from "./matrix-type.ts";
import { checkString } from "./strings.ts";

/** @hime5 fu4.call-input.single-expression Count of expressions a reusable workflow input must hold for its value to take that expression's type. */
const SINGLE = 1;

/** @hime5 fu4.call-input.call-types Expression type each declared kind of a reusable workflow input accepts, used to check the values a caller passes in with. */
export const CALL_TYPES: Readonly<Record<CallInputKind, ExprType>> = {
  any: ANY,
  boolean: BOOL,
  number: NUMBER,
  string: STRING,
};

const givenType = (typed: readonly Typed[], value: Text): ExprType => {
  if (Arr.isReadonlyArrayEmpty(typed)) {
    return literalType(value.value);
  }
  const one = Arr.head(typed);
  if (typed.length === SINGLE && isExpressionAssigned(value.value) && Option.isSome(one)) {
    return one.value.type;
  }
  return STRING;
};

export interface Call {
  readonly env: ExprEnv;
  readonly uses: Text;
  readonly declared: Readonly<Record<string, CallInput>>;
}

const checkInput =
  ({ env, uses }: Call, spec: CallInput) =>
  (input: CallValue, typed: readonly Typed[]): void => {
    const expected = CALL_TYPES[spec.kind];
    const given = givenType(typed, input.value);
    if (spec.kind !== "any" && !assignable(expected)(given)) {
      env.fail(
        input.value,
        `input ${quote(spec.name)} is typed as ${describe(expected)} by reusable workflow ${quote(uses.value)}. ${describe(given)} value cannot be assigned`,
      );
    }
  };

export const checkCallInputs =
  (call: Call) =>
  (found: WorkflowCall): void => {
    for (const [id, input] of Rec.toEntries(found.inputs)) {
      const typed = checkString(call.env)(input.value, "jobs.<job_id>.with.<input_id>");
      for (const spec of Option.toArray(Rec.get(call.declared, id))) {
        checkInput(call, spec)(input, typed);
      }
    }
  };

import { Option, Record as Rec, Result, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { findReusable } from "#/presets/workflow/index.ts";
import type { WorkflowCall, CallInput } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { checkCallInputs } from "./call-input.ts";
import type { ExprEnv } from "./env.ts";
import { checkString } from "./strings.ts";
import type { Maybe } from "./strings.ts";

/** Inputs the called reusable workflow declares, reporting it when its file cannot be read. */
const inputsOf = (
  env: ExprEnv,
  project: Project,
  uses: Text,
): Readonly<Record<string, CallInput>> =>
  Option.match(findReusable(project)(uses.value), {
    onNone: () => ({}),
    onSome: (result) =>
      Result.match(result, {
        onFailure: (message) => {
          env.fail(uses, message);
          return {};
        },
        onSuccess: (metadata) => metadata.inputs,
      }),
  });

/** Pairs a job that calls a reusable workflow with its uses value, if it has one. */
const usesOf = (call: WorkflowCall): Option.Option<readonly [WorkflowCall, Text]> =>
  pipe(
    Option.fromNullishOr(call.uses),
    Option.map((uses) => [call, uses] as const),
  );

/**
 * Checks the expressions in a reusable workflow call: its uses value, its inputs against the
 * declared ones, and its secrets.
 */
export const checkCall =
  (env: ExprEnv) =>
  (project: Project) =>
  (found: Maybe<WorkflowCall>): void => {
    const call = pipe(Option.fromNullishOr(found), Option.flatMap(usesOf));
    for (const [each, uses] of Option.toArray(call)) {
      checkString(env)(uses, "");
      const declared = inputsOf(env, project, uses);
      checkCallInputs({ env, uses, declared })(each);
      for (const secret of Rec.values(each.secrets)) {
        checkString(env)(secret.value, "jobs.<job_id>.secrets.<secret_id>");
      }
    }
  };

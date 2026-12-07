import { Array as Arr, Option, Record as Rec, Result, String as Str, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { findAction, popular } from "#/presets/action/index.ts";
import type { ActionMetadata } from "#/presets/action/index.ts";
import { STRING, loose, mapOf, strict } from "#/presets/expression/index.ts";
import type { ObjectType } from "#/presets/expression/index.ts";
import { localPath } from "#/presets/uses/index.ts";
import { findReusable } from "#/presets/workflow/index.ts";
import type { Job, Workflow } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { ExprEnv } from "./env.ts";

/**
 * Uses prefix of actions/github-script, whose outputs are arbitrary and whose script input is
 * JavaScript.
 * @hime5 fu4.outputs.github-script-uses
 */
export const GITHUB_SCRIPT = "actions/github-script@";

/** Outputs of unknown names, each a string. */
const stringMap = (): ObjectType => mapOf(STRING);

/** Property pairing an output name with the string type. */
const stringEntry = (name: string): readonly [string, typeof STRING] => [name, STRING];

/** Object type with exactly the given output names, each a string. */
const stringProps = (names: readonly string[]): ObjectType => {
  const entries = pipe(names, Arr.map(stringEntry));
  return strict(Rec.fromEntries(entries));
};

/**
 * Outputs an action declares in its metadata, open-ended when the metadata says to skip checking
 * them.
 */
const actionOutputs = (metadata: ActionMetadata): ObjectType => {
  if (metadata.skipOutputs) {
    return loose();
  }
  return stringProps(pipe(Rec.keys(metadata.outputs), Arr.map(Str.toLowerCase)));
};

/** Outputs a reusable workflow declares, reporting a workflow that cannot be read. */
export const reusableOutputs =
  (env: ExprEnv) =>
  (project: Project) =>
  (uses: Option.Option<Text>): ObjectType => {
    const found = pipe(
      uses,
      Option.flatMap((text) =>
        Option.map(findReusable(project)(text.value), (result) => ({ text, result })),
      ),
    );
    return Option.match(found, {
      onNone: stringMap,
      onSome: ({ text, result }) =>
        Result.match(result, {
          onFailure: (message) => {
            env.fail(text, message);
            return stringMap();
          },
          onSuccess: (metadata) => stringProps(Rec.keys(metadata.outputs)),
        }),
    });
  };

/** Outputs of an action in the repository, reporting a metadata file that cannot be read. */
const localOutputs = (env: ExprEnv, project: Project, uses: Text): ObjectType =>
  Option.match(findAction(project)(uses.value), {
    onNone: stringMap,
    onSome: (result) =>
      Result.match(result, {
        onFailure: (message) => {
          env.fail(uses, message);
          return stringMap();
        },
        onSuccess: (found) => actionOutputs(found.metadata),
      }),
  });

/**
 * Outputs a step's action provides, from local metadata, known popular actions or as any string
 * when unknown.
 */
export const actionOutputsOf =
  (env: ExprEnv) =>
  (project: Project) =>
  (uses: Option.Option<Text>): ObjectType =>
    Option.match(uses, {
      onNone: stringMap,
      onSome: (text) => {
        if (Option.isSome(localPath(text.value))) {
          return localOutputs(env, project, text);
        }
        if (Str.startsWith(GITHUB_SCRIPT)(text.value)) {
          return loose();
        }
        return Option.match(popular(text.value), { onNone: stringMap, onSome: actionOutputs });
      },
    });

/**
 * What a dependent job can learn about a job's outputs: the names it declares or the reusable
 * workflow it calls.
 */
export type JobInfo =
  | { readonly type: "steps"; readonly outputs: readonly string[] }
  | { readonly type: "call"; readonly uses: Option.Option<Text> };

/** Output information of every job in a workflow, keyed by job id. */
export const jobInfos = (workflow: Workflow): Readonly<Record<string, JobInfo>> =>
  pipe(
    workflow.jobs ?? {},
    Rec.map((job): JobInfo =>
      Option.match(Option.fromNullishOr(job.workflowCall), {
        onNone: () => ({ type: "steps", outputs: Rec.keys(job.outputs) }),
        onSome: (call) => ({ type: "call", uses: Option.fromNullishOr(call.uses) }),
      }),
    ),
  );

/** Outputs of a job as seen by jobs that need it. */
const outputsOf = (env: ExprEnv, project: Project, info: JobInfo): ObjectType => {
  if (info.type === "steps") {
    return stringProps(info.outputs);
  }
  return reusableOutputs(env)(project)(info.uses);
};

/** Needs context of a job, typing the outputs and result of each job it depends on. */
export const needsType =
  (env: ExprEnv) =>
  (project: Project) =>
  (job: Job, infos: Readonly<Record<string, JobInfo>>): ObjectType => {
    let props: Readonly<Record<string, ObjectType>> = {};
    for (const need of job.needs) {
      const id = Str.toLowerCase(need.value);
      const info = Rec.get(infos, id);
      if (id !== job.id.value && !Rec.has(props, id) && Option.isSome(info)) {
        const outputs = outputsOf(env, project, info.value);
        props = Rec.set(props, id, strict({ outputs, result: STRING }));
      }
    }
    return strict(props);
  };

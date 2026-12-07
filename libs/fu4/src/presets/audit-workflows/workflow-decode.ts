import { Array as Arr, Option, Result, pipe } from "effect";

import type { EnvValue } from "#/presets/audit-workflows/common-model.ts";
import { CACHE_MODES } from "#/presets/audit-workflows/common-model.ts";
import type {
  Concurrency,
  Defaults,
  DeploymentEnvironment,
  JobModel,
  NormalJobModel,
  RawStep,
  ReusableJobModel,
  RunsOn,
  Secrets,
  SharedStepFields,
  StepModel,
  WorkflowModel,
} from "#/presets/audit-workflows/workflow-model.ts";

import {
  DEFAULT_PERMISSIONS,
  boolOrString,
  env,
  ifCondition,
  loe,
  permissions,
  reusableUses,
  stepHead,
  stepUses,
} from "./common.ts";
import {
  anyScalar,
  boolean,
  defaulted,
  entriesOf,
  literal,
  map,
  number,
  optional,
  required,
  sequence,
  string,
  struct,
  untagged,
  unit,
} from "./decode.ts";
import type { Decoder, Fields } from "./decode.ts";
import { container, services, strategy } from "./job-decode.ts";
import { nullAsTrue, trigger } from "./trigger-decode.ts";
import { emptyEnv, noStrings, strings } from "./workflow-shared.ts";

/** Reads the default shell and working directory given to run steps. */
const runDefaults = struct((fields) =>
  Result.gen(function* decode() {
    const shell = yield* optional("shell")(loe(string))(fields);
    const workingDirectory = yield* optional("working-directory")(anyScalar)(fields);
    return { shell, workingDirectory };
  }),
);

/** Reads the defaults block of a workflow or job. */
const defaults: Decoder<Defaults> = struct((fields) =>
  Result.map(optional("run")(runDefaults)(fields), (run) => ({ run })),
);

/** Reads a concurrency setting, either a bare group name or a group with cancel-in-progress. */
const concurrency: Decoder<Concurrency> = untagged<Concurrency>(
  map(string)((group) => ({ type: "bare", group })),
  struct((fields) =>
    Result.gen(function* decode() {
      const group = yield* required("group")(string)(fields);
      const cancelInProgress = yield* defaulted("cancel-in-progress")(loe(boolean))(
        () => ({ type: "literal", value: false }) as const,
      )(fields);
      return { type: "rich", group, cancelInProgress };
    }),
  ),
);

/**
 * Reads a runs-on object that picks runners by group and labels, requiring at least one of them.
 */
const runsOnGroup: Decoder<RunsOn> = struct((fields) =>
  Result.gen(function* decode() {
    const group = yield* optional("group")(string)(fields);
    const labels = yield* defaulted("labels")(strings)(noStrings)(fields);
    return yield* Result.liftPredicate(
      { type: "group" as const, group, labels },
      () => Option.isSome(group) || Arr.isReadonlyArrayNonEmpty(labels),
      () => "runs-on must provide either `group` or one or more `labels`",
    );
  }),
);

/** Reads where a job runs, either a list of labels or a runner group. */
const runsOn: Decoder<RunsOn> = untagged<RunsOn>(
  map(strings)((labels) => ({ type: "target", labels })),
  runsOnGroup,
);

/** Reads a job's deployment environment, either a name or a name with a URL. */
const environment: Decoder<DeploymentEnvironment> = untagged<DeploymentEnvironment>(
  map(string)((name) => ({ type: "name", name })),
  struct((fields) =>
    Result.gen(function* decode() {
      const name = yield* required("name")(string)(fields);
      const url = yield* optional("url")(string)(fields);
      return { type: "name-url", name, url };
    }),
  ),
);

/** Reads the fields every workflow step may carry besides what it does. */
const shared = (fields: Fields): Result.Result<SharedStepFields, string> =>
  Result.gen(function* decode() {
    const head = yield* stepHead(fields);
    yield* optional("timeout-minutes")(loe(number))(fields);
    yield* defaulted("continue-on-error")(loe(boolean))(
      () => ({ type: "literal", value: false }) as const,
    )(fields);
    yield* defaulted("background")(boolean)(() => false)(fields);
    const stepEnv = yield* defaulted("env")(loe(env))(emptyEnv)(fields);
    return { ...head, env: stepEnv };
  });

/** Reads a workflow step that calls an action, with its with arguments. */
const usesStep: Decoder<StepModel> = struct((fields) =>
  Result.gen(function* decode() {
    const uses = yield* required("uses")(stepUses)(fields);
    const withs = yield* defaulted("with")(loe(env))(emptyEnv)(fields);
    const common = yield* shared(fields);
    return {
      ...common,
      body: { type: "uses", uses, with: withs },
    };
  }),
);

/** Reads a workflow step that runs a shell command. */
const runStep: Decoder<StepModel> = struct((fields) =>
  Result.gen(function* decode() {
    const run = yield* required("run")(boolOrString)(fields);
    const workingDirectory = yield* optional("working-directory")(string)(fields);
    const shell = yield* optional("shell")(loe(string))(fields);
    const common = yield* shared(fields);
    return {
      ...common,
      body: { type: "run", run, workingDirectory, shell },
    };
  }),
);

/**
 * Builds a decoder for a step that only controls the flow of the steps around it, keyed by the
 * given field.
 */
const control = (field: string, decoder: Decoder<unknown>): Decoder<RawStep> =>
  struct((fields) =>
    Result.gen(function* decode() {
      yield* optional("name")(string)(fields);
      yield* optional("id")(string)(fields);
      yield* required(field)(decoder)(fields);
      return { type: "control" };
    }),
  );

/** Reads a workflow step that either calls an action or runs a command. */
const stepModel = untagged<StepModel>(usesStep, runStep);

/** Reads one entry of a job's steps: an ordinary step, a wait, cancel or a parallel group. */
const step: Decoder<RawStep> = untagged<RawStep>(
  map(stepModel)((each): RawStep => ({ type: "step", step: each })),
  control("wait", strings),
  control("wait-all", untagged<boolean>(boolean, nullAsTrue)),
  control("cancel", string),
  struct((fields) =>
    Result.map(required("parallel")(sequence(stepModel))(fields), (steps) => ({
      type: "parallel",
      steps,
    })),
  ),
);

/** Fields shared by normal jobs and jobs that call a reusable workflow. */
type JobCommon = Pick<NormalJobModel, "name" | "cacheMode" | "permissions" | "needs" | "if">;

/** Reads the name, cache mode, permissions, needs and condition every job has. */
const jobCommon = (fields: Fields): Result.Result<JobCommon, string> =>
  Result.all({
    name: optional("name")(string)(fields),
    cacheMode: optional("cache-mode")(literal(CACHE_MODES))(fields),
    permissions: defaulted("permissions")(permissions)(() => DEFAULT_PERMISSIONS)(fields),
    needs: defaulted("needs")(strings)(noStrings)(fields),
    if: optional("if")(ifCondition)(fields),
  });

/** Reads a boolean that may also be given as an expression. */
const loeBoolean = loe(boolean);

/** Reads a number that may also be given as an expression. */
const loeNumber = loe(number);

/** Reads the list of a job's steps. */
const sequenceStep = sequence(step);

/** Reads an environment mapping that may also be given as an expression. */
const loeEnv = loe(env);

/** Reads a runs-on value that may also be given as an expression. */
const loeRunsOn = loe(runsOn);

/** Reads a job that runs steps on a runner. */
const normalJob: Decoder<JobModel> = struct((fields) =>
  Result.map(
    Result.all({
      common: jobCommon(fields),
      runsOn: required("runs-on")(loeRunsOn)(fields),
      environment: optional("environment")(environment)(fields),
      concurrency: optional("concurrency")(concurrency)(fields),
      outputs: defaulted("outputs")(env)(() => new Map())(fields),
      env: defaulted("env")(loeEnv)(emptyEnv)(fields),
      defaults: optional("defaults")(defaults)(fields),
      steps: required("steps")(sequenceStep)(fields),
      timeout: optional("timeout-minutes")(loeNumber)(fields),
      strategy: optional("strategy")(strategy)(fields),
      continueOnError: defaulted("continue-on-error")(loeBoolean)(
        () => ({ type: "literal", value: false }) as const,
      )(fields),
      container: optional("container")(container)(fields),
      services: defaulted("services")(services)(() => ({ type: "literal", value: [] }))(fields),
    }),
    ({
      common,
      outputs: _outputs,
      timeout: _timeout,
      continueOnError: _continue,
      ...rest
    }): NormalJobModel => ({
      type: "normal",
      ...common,
      ...rest,
    }),
  ),
);

/** Treats an empty secrets value as an empty mapping. */
const nullAsEmptyEnv = map(unit)((): ReadonlyMap<string, EnvValue> => new Map());

/** Reads secrets passed explicitly to a reusable workflow as a mapping. */
const secretsEnv = untagged<ReadonlyMap<string, EnvValue>>(env, nullAsEmptyEnv);

/** Accepts the keyword that passes every caller secret to a reusable workflow. */
const inherit = literal(["inherit"]);

/** Reads the secrets a job passes to a reusable workflow, inherited or listed. */
const secrets: Decoder<Secrets> = untagged<Secrets>(
  map(inherit)((): Secrets => ({ type: "inherit" })),
  map(secretsEnv)((each): Secrets => ({ type: "env", env: each })),
);

/** Reads a job that calls a reusable workflow. */
const reusableJob: Decoder<JobModel> = struct((fields) =>
  Result.map(
    Result.all({
      common: jobCommon(fields),
      uses: required("uses")(reusableUses)(fields),
      with: defaulted("with")(loeEnv)(emptyEnv)(fields),
      secrets: optional("secrets")(secrets)(fields),
    }),
    ({ common, ...rest }): ReusableJobModel => ({ type: "reusable", ...common, ...rest }),
  ),
);

/** Reads one job, either normal or calling a reusable workflow. */
const job = untagged<JobModel>(normalJob, reusableJob);

/** Reads a workflow's jobs keyed by their ids. */
const jobs: Decoder<WorkflowModel["jobs"]> = (node) =>
  Result.flatMap(entriesOf(node), (entries) =>
    Result.all(
      pipe(
        entries,
        Arr.map(([id, each]) => Result.map(job(each), (decoded) => [id, decoded] as const)),
      ),
    ),
  );

/** Reads a workflow file into the model the workflow audit checks. */
export const decodeWorkflow: Decoder<WorkflowModel> = struct((fields) =>
  Result.all({
    name: optional("name")(anyScalar)(fields),
    runName: optional("run-name")(anyScalar)(fields),
    on: required("on")(trigger)(fields),
    cacheMode: optional("cache-mode")(literal(CACHE_MODES))(fields),
    permissions: defaulted("permissions")(permissions)(() => DEFAULT_PERMISSIONS)(fields),
    env: defaulted("env")(loe(env))(emptyEnv)(fields),
    defaults: optional("defaults")(defaults)(fields),
    concurrency: optional("concurrency")(concurrency)(fields),
    jobs: required("jobs")(jobs)(fields),
  }),
);

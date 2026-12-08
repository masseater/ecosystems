import { Array as Arr, Match, Option, String as Str, pipe } from "effect";

import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { NormalJob } from "#/presets/audit-workflows/input-model.ts";
import { childOf, leafExpressions, matchesPattern } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Literal, Spanned } from "#/presets/expression-tree/index.ts";
import hosted from "#/presets/upstream/zizmor/github-hosted-runners.json" with { type: "json" };

import { asBare, extracted, parseBare } from "./expressions.ts";
import { isStaticExpansion } from "./matrix.ts";
import { jobLocation, matrixOf } from "./workflow.ts";

/**
 * Labels of the runners GitHub hosts.
 * @hime5 fu4.runners.github-hosted-labels
 */
const HOSTED: ReadonlySet<string> = new Set(hosted);

/**
 * Why a job is considered self-hosted: the self-hosted label, a runner group, or a label the policy
 * denies.
 */
export type RunnerEvidence = "classic-sentinel" | "runner-group" | "explicitly-flagged";

/** Who owns the machine a job runs on, as far as the workflow tells. */
export type Runner =
  | { readonly type: "github-owned" }
  | { readonly type: "third-party" }
  | {
      readonly type: "self-hosted";
      readonly location: SymbolicLocation;
      readonly evidence: RunnerEvidence;
      readonly fromMatrix: boolean;
    }
  | {
      readonly type: "indeterminate";
      readonly location: SymbolicLocation;
      readonly selfHostedEvidence: boolean;
      readonly fromMatrix: boolean;
    };

/** Labels to treat as self-hosted and runner groups to trust. */
export interface RunnerPolicy {
  readonly denyRunners: ReadonlySet<string>;
  readonly allowGroups: ReadonlySet<string>;
}

/** The job and policy a runs-on value is judged in, and whether it came from a matrix. */
interface Scope {
  readonly job: NormalJob;
  readonly policy: RunnerPolicy;
  readonly fromMatrix: boolean;
}

/** A matrix value with whether it is fixed in the workflow. */
type Expanded = readonly [boolean, string];

/** Compares labels ignoring case. */
const sameText =
  (left: string) =>
  (right: string): boolean =>
    Str.toLowerCase(left) === Str.toLowerCase(right);

/** A self-hosted runner finding located at the job. */
const selfHosted =
  (evidence: RunnerEvidence) =>
  ({ job, fromMatrix }: Scope): Runner => ({
    type: "self-hosted",
    location: jobLocation(job),
    evidence,
    fromMatrix,
  });

/** Classifies one runner label as denied, GitHub-hosted or third-party. */
const evaluateRunner =
  (scope: Scope) =>
  (label: string): Runner => {
    if (pipe(Arr.fromIterable(scope.policy.denyRunners), Arr.some(sameText(label)))) {
      return selfHosted("explicitly-flagged")(scope);
    }
    if (HOSTED.has(label)) {
      return { type: "github-owned" };
    }
    return { type: "third-party" };
  };

/** Tells whether text hints at a self-hosted runner by naming it or a denied label. */
const selfHostedEvidence =
  (policy: RunnerPolicy) =>
  (input: string): boolean =>
    Str.includes("self-hosted")(Str.toLowerCase(input)) ||
    pipe(
      Arr.fromIterable(policy.denyRunners),
      Arr.some((runner) => Str.includes(runner)(input)),
    );

/** A runner that cannot be classified statically, noting any self-hosted hint. */
const indeterminate =
  ({ job, fromMatrix }: Scope) =>
  (evidence: boolean): Runner => ({
    type: "indeterminate",
    location: jobLocation(job),
    selfHostedEvidence: evidence,
    fromMatrix,
  });

/** Text of an expression literal as it would appear as a label. */
const literalText: (literal: Literal) => string = Match.type<Literal>().pipe(
  Match.discriminatorsExhaustive("kind")({
    string: (literal) => literal.value,
    null: () => "null",
    number: (literal) => String(literal.value),
    boolean: (literal) => String(literal.value),
  }),
);

/** Tells whether an expression reads from the matrix context. */
const isMatrix = childOf("matrix");

/** Classifies the runners a matrix can supply, flagging self-hosted when any fixed value is. */
const matrixRunners =
  (scope: Scope) =>
  (expanded: readonly Expanded[]): readonly Runner[] => {
    const statics = pipe(
      expanded,
      Arr.filter(([isStatic]) => isStatic),
      Arr.map(([, value]) => value),
    );
    if (pipe(statics, Arr.some(sameText("self-hosted")))) {
      return [selfHosted("classic-sentinel")(scope)];
    }
    if (pipe(statics, Arr.some(selfHostedEvidence(scope.policy)))) {
      return [indeterminate(scope)(true)];
    }
    return pipe(
      expanded,
      Arr.map(([isStatic, value]) => {
        if (isStatic) {
          return evaluateRunner(scope)(value);
        }
        return indeterminate(scope)(false);
      }),
    );
  };

/** Runners a matrix reference in runs-on can produce. */
const fromMatrix =
  (scope: Scope) =>
  (context: ContextExpr): readonly Runner[] =>
    Option.match(matrixOf(scope.job), {
      onNone: () => [indeterminate({ ...scope, fromMatrix: false })(false)],
      onSome: (matrix) =>
        pipe(
          matrix.expansions,
          Arr.filter((expansion) => matchesPattern(expansion.path)(context)),
          Arr.map((expansion): Expanded => [isStaticExpansion(expansion), expansion.value]),
          matrixRunners({ ...scope, fromMatrix: true }),
        ),
    });

/** Runners one leaf of a runs-on expression can produce. */
const expand =
  (scope: Scope) =>
  (leaf: Spanned): readonly Runner[] => {
    const { expr } = leaf;
    if (expr.type === "literal") {
      return [evaluateRunner(scope)(literalText(expr.literal))];
    }
    if (expr.type === "context" && isMatrix(expr)) {
      return fromMatrix(scope)(expr);
    }
    return [indeterminate(scope)(selfHostedEvidence(scope.policy)(leaf.origin.raw))];
  };

/** Runners of a runner group, trusted only when the policy allows the group. */
const groupRunners =
  (scope: Scope) =>
  (group: string): readonly Runner[] => {
    if (pipe(Arr.fromIterable(scope.policy.allowGroups), Arr.some(sameText(group)))) {
      return [{ type: "github-owned" }];
    }
    return [selfHosted("runner-group")(scope)];
  };

/** A runner from an expression that does not parse. */
const opaqueRunner =
  (scope: Scope) =>
  (bare: string): Runner => {
    const evidence = selfHostedEvidence(scope.policy)(bare);
    return indeterminate(scope)(evidence);
  };

/** Runners a runs-on expression can produce. */
const expressionRunners =
  (scope: Scope) =>
  (raw: string): readonly Runner[] =>
    Option.match(parseBare(raw), {
      onNone: () => [opaqueRunner(scope)(asBare(extracted(raw)))],
      onSome: (parsed) => pipe(leafExpressions(parsed), Arr.flatMap(expand(scope))),
    });

/** Every runner a job can run on, classified by who owns it, for the self-hosted runner audit. */
export const runnersOf =
  (job: NormalJob) =>
  (policy: RunnerPolicy): readonly Runner[] => {
    const scope: Scope = { job, policy, fromMatrix: false };
    const { runsOn } = job.model;
    if (runsOn.type === "expr") {
      return expressionRunners(scope)(runsOn.raw);
    }
    const { value } = runsOn;
    if (value.type !== "target") {
      return Option.match(value.group, { onNone: () => [], onSome: groupRunners(scope) });
    }
    if (pipe(value.labels, Arr.some(sameText("self-hosted")))) {
      return [selfHosted("classic-sentinel")(scope)];
    }
    return pipe(value.labels, Arr.map(evaluateRunner(scope)));
  };

import { Option, pipe } from "effect";

import type { AuditContext, Produced, RepoView } from "#/presets/audit-workflows/audit.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { AuditInput, ReusableJob } from "#/presets/audit-workflows/input-model.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";

import { annotated, primary, withinText, withKeys } from "./location.ts";
import { repoLocation, repoLocationWithGrip } from "./pre-commit.ts";
import { targetRef, targetText, usesRef } from "./uses.ts";
import type { RepoRef } from "./uses.ts";
import { jobLocation, jobLocationWithGrip } from "./workflow.ts";

/**
 * Where a pinned reference was written: a workflow step, a reusable workflow call or a pre-commit
 * repository entry.
 */
export type TargetKind = "step" | "reusable" | "repo";

/**
 * A remote repository reference found in a workflow or pre-commit config, with its ref and where to
 * report findings about it.
 */
export interface UsesTarget {
  readonly kind: TargetKind;
  readonly input: AuditInput;
  readonly ref: RepoRef;
  readonly raw: string;
  readonly repo: string;
  readonly location: SymbolicLocation;
  readonly grip: SymbolicLocation;
  readonly at: (annotation: string) => SymbolicLocation;
}

/** The parsed value of a job's uses field, which may point at a repository or a local path. */
type Uses = ReusableJob["model"]["uses"];

/** An audit rule run over one remote reference, producing the findings it has about it. */
export type Check = (target: UsesTarget, context: AuditContext) => Produced;

/**
 * The text of a reference as it appears in the file, with the key it sits under and the repository
 * it names.
 */
interface Written {
  readonly key: string;
  readonly text: string;
  readonly raw: string;
  readonly repo: string;
}

/** Where a reference sits in its input file, used to locate findings on it. */
interface Place {
  readonly kind: TargetKind;
  readonly input: AuditInput;
  readonly location: SymbolicLocation;
  readonly grip: SymbolicLocation;
}

/** Builds a reference target whose findings point inside the written text under its key. */
const targetOf =
  ({ kind, input, location, grip }: Place) =>
  ({ key, text, raw, repo }: Written, ref: RepoRef): UsesTarget => {
    const within = withinText(text);
    return {
      kind,
      input,
      ref,
      raw,
      repo,
      location,
      grip,
      at: (annotation) => pipe(location, withKeys(key), within, annotated(annotation), primary),
    };
  };

/**
 * Turns a uses field into a target when it names a repository, and skips local paths and docker
 * images.
 */
const usesTarget = (uses: Uses, place: Place): Option.Option<UsesTarget> => {
  if (uses.type !== "repository") {
    return Option.none();
  }
  const written = { key: "uses", text: uses.slug, raw: uses.raw, repo: uses.slug };
  return Option.some(targetOf(place)(written, usesRef(uses)));
};

/** Runs a rule on a target when one was found and produces nothing otherwise. */
const checked =
  (check: Check, context: AuditContext) =>
  (target: Option.Option<UsesTarget>): Produced =>
    Option.match(target, {
      onNone: (): Produced => [],
      onSome: (found) => check(found, context),
    });

/** Adapts a reference rule to workflow steps that call an action. */
export const stepTargetCheck =
  (check: Check) =>
  (view: StepView, context: AuditContext): Produced => {
    if (view.body.type !== "uses") {
      return [];
    }
    const place: Place = {
      kind: "step",
      input: view.input,
      location: view.location,
      grip: view.locationWithGrip,
    };
    return checked(check, context)(usesTarget(view.body.uses, place));
  };

/** Adapts a reference rule to jobs that call a reusable workflow. */
export const reusableTargetCheck =
  (check: Check) =>
  (job: ReusableJob, context: AuditContext): Produced => {
    const place: Place = {
      kind: "reusable",
      input: job.workflow,
      location: jobLocation(job),
      grip: jobLocationWithGrip(job),
    };
    return checked(check, context)(usesTarget(job.model.uses, place));
  };

/** Adapts a reference rule to remote repositories listed in a pre-commit config. */
export const repoTargetCheck =
  (check: Check) =>
  (repo: RepoView, context: AuditContext): Produced => {
    const { model } = repo;
    if (model.type !== "remote") {
      return [];
    }
    const place: Place = {
      kind: "repo",
      input: repo.input,
      location: repoLocation(repo),
      grip: repoLocationWithGrip(repo),
    };
    const written = {
      key: "repo",
      text: targetText(model.target),
      raw: model.rev,
      repo: model.repo,
    };
    return check(targetOf(place)(written, targetRef(model.target)(model.rev)), context);
  };

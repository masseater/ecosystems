import { Array as Arr, Effect, Option, pipe } from "effect";

import type { Audit, AuditContext, Drafts } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Severity } from "#/presets/audit-workflows/finding-model.ts";
import { atPath, confidence, severity, singleDraft } from "#/presets/audit-workflows/finding.ts";
import { longestTag, lookupRef } from "#/presets/audit-workflows/github-refs.ts";
import type { Advisory, GitHubClient, GitHubEffect } from "#/presets/audit-workflows/github.ts";
import { annotated, primary, withKeys, withUrl } from "#/presets/audit-workflows/location.ts";
import { onlineCheck } from "#/presets/audit-workflows/online.ts";
import { stepTargetCheck } from "#/presets/audit-workflows/uses-targets.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { commitRef, refSlug, symbolicRef } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary reported with findings about actions that have published security
 * advisories.
 * @hime5 fu4.known-vulnerable-actions.meta
 */
const meta = {
  ident: "known-vulnerable-actions",
  desc: "action has a known vulnerability",
} as const;

/**
 * Maps a GitHub advisory's severity to a finding severity, treating anything above medium as high.
 */
const severityOf = (advisory: Advisory): Severity => {
  if (advisory.severity === "low") {
    return "low";
  }
  if (advisory.severity === "medium") {
    return "medium";
  }
  return "high";
};

/**
 * Resolves a branch or tag reference to the longest tag on its commit, falling back to the
 * reference itself.
 */
const symbolicVersion =
  (client: GitHubClient, target: UsesTarget, slug: string) =>
  (name: string): GitHubEffect<Option.Option<string>> =>
    Effect.flatMap(
      lookupRef(client)(slug)(name),
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (found) =>
          Effect.map(longestTag(client)(target.ref)(found.commit), (tag) =>
            tag.pipe(
              Option.match({ onNone: () => name, onSome: (each) => each.name }),
              Option.some,
            ),
          ),
      }),
    );

/** Finds the version an action reference points at, whether it names a tag, branch or commit. */
const versionOf =
  (client: GitHubClient, target: UsesTarget) =>
  (slug: string): GitHubEffect<Option.Option<string>> =>
    Option.match(symbolicRef(target.ref), {
      onSome: symbolicVersion(client, target, slug),
      onNone: () =>
        Option.match(commitRef(target.ref), {
          onNone: () => Effect.succeedNone,
          onSome: (commit) =>
            Effect.map(
              longestTag(client)(target.ref)(commit),
              Option.map((tag) => tag.name),
            ),
        }),
    });

/**
 * Turns an advisory into a high-confidence finding on the step's uses key, linking the advisory.
 */
const draftOf =
  (target: UsesTarget) =>
  (advisory: Advisory): Drafts =>
    singleDraft(
      meta,
      confidence(SEVERITY.high),
      severity(severityOf(advisory)),
      atPath(
        target.location,
        primary,
        withKeys("uses"),
        withUrl(`https://github.com/advisories/${advisory.id}`),
        annotated(advisory.id),
      ),
    );

/**
 * Looks up advisories for the referenced action version and drafts a finding for each that the
 * config does not allow.
 */
const findings =
  (client: GitHubClient, target: UsesTarget, context: AuditContext) =>
  (slug: string): GitHubEffect<Drafts> =>
    Effect.flatMap(
      versionOf(client, target)(slug),
      Option.match({
        onNone: () => Effect.succeed<Drafts>([]),
        onSome: (version) =>
          Effect.map(client.advisories(slug)(version), (advisories) =>
            pipe(
              advisories,
              Arr.filter((advisory) => !context.config.knownVulnerableAllow.has(advisory.id)),
              Arr.flatMap(draftOf(target)),
            ),
          ),
      }),
    );

/**
 * Online check that resolves the repository slug of a uses reference and reports its advisories.
 */
const check = onlineCheck((target) => refSlug(target.ref))(
  ({ client, found: slug, target, context }) => findings(client, target, context)(slug.full),
);

/** Applies the advisory check to the target a step uses. */
const step = stepTargetCheck(check);

/**
 * Audit that reports steps using an action version with a published security advisory.
 * @hime5 fu4.known-vulnerable-actions.audit
 */
export const knownVulnerableActions: Audit = {
  ...meta,
  step,
  compositeStep: step,
};

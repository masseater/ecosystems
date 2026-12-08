import { Effect, Option, pipe } from "effect";

import type { Drafts } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Comment, FindingDraft } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atRaw,
  confidence,
  finding,
  persona,
  severity,
  tip,
} from "#/presets/audit-workflows/finding.ts";
import { longestTag, lookupRef } from "#/presets/audit-workflows/github-refs.ts";
import type { GitHubEffect, NamedRef, ResolvedRef } from "#/presets/audit-workflows/github.ts";
import { hidden } from "#/presets/audit-workflows/location.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";

import { commentLocation, flagged, suggested } from "./ref-version-mismatch-parts.ts";
import type { CommentState, Pin } from "./ref-version-mismatch-parts.ts";

/**
 * Identifier and summary of the audit that flags a hash-pinned action whose version comment is
 * missing or names another commit.
 * @hime5 fu4.ref-version-mismatch-drafts.meta
 */
export const meta = {
  ident: "ref-version-mismatch",
  desc: "action's hash pin has mismatched or missing version comment",
} as const;

/**
 * Annotation shown on the uses line and the advice for fixing it when the version comment is
 * missing or lacks a version.
 */
interface Wording {
  readonly annotation: string;
  readonly advice: string;
}

/**
 * Picks the annotation and advice for a pin with no comment or with a comment that carries no
 * version, naming the tag to write.
 */
const wording = (state: CommentState, tag: string): Wording => {
  if (state.type === "missing") {
    return { annotation: "missing version comment", advice: `add version comment '# ${tag}'` };
  }
  return {
    annotation: "comment does not contain a version",
    advice: `rewrite comment to include '# ${tag}'`,
  };
};

/**
 * Builds the pedantic low-severity finding for a pin without a version comment, once a tag pointing
 * at the pinned commit is known.
 */
const missingVersion =
  (pin: Pin, state: CommentState) =>
  (tag: NamedRef): Drafts => {
    const { annotation, advice } = wording(state, tag.name);
    return [
      pipe(
        finding(meta),
        severity(SEVERITY.low),
        confidence(SEVERITY.high),
        persona(PERSONA.pedantic),
        at(hidden(pin.target.location)),
        at(flagged(annotation)(pin)),
        tip(advice),
      ),
    ];
  };

/**
 * Looks up the longest tag that points at the pinned commit and reports the missing version only
 * when one exists.
 */
const withoutVersion = (pin: Pin, state: CommentState): GitHubEffect<Drafts> =>
  Effect.map(longestTag(pin.client)(pin.target.ref)(pin.commit), (tag) =>
    Option.match(tag, {
      onNone: (): Drafts => [],
      onSome: missingVersion(pin, state),
    }),
  );

/** Adds to a finding the tag that really points at the pinned commit, when GitHub knows one. */
const withSuggestion =
  (target: UsesTarget) =>
  (draft: FindingDraft) =>
  (tag: Option.Option<NamedRef>): FindingDraft =>
    Option.match(tag, {
      onNone: () => draft,
      onSome: (found) => at(hidden(target.location), suggested(found.name)(target))(draft),
    });

/**
 * Builds the medium-severity finding for a version comment that resolves to a different commit than
 * the pin, with a suggested tag.
 */
const mismatch =
  (pin: Pin, version: string, comment: Comment) =>
  (found: Option.Option<ResolvedRef>): GitHubEffect<Drafts> => {
    const draft = pipe(
      finding(meta),
      severity(SEVERITY.medium),
      confidence(SEVERITY.high),
      at(hidden(pin.target.location)),
      atRaw(commentLocation({ target: pin.target, version, comment })(found)),
    );
    return Effect.map(longestTag(pin.client)(pin.target.ref)(pin.commit), (tag): Drafts => [
      withSuggestion(pin.target)(draft)(tag),
    ]);
  };

/**
 * Resolves the version in the comment on GitHub and reports nothing when it points at the pinned
 * commit.
 */
const withVersion = (pin: Pin, version: string, comment: Comment): GitHubEffect<Drafts> =>
  Effect.flatMap(lookupRef(pin.client)(pin.slug)(version), (found) => {
    if (Option.exists(found, (ref) => ref.commit === pin.commit)) {
      return Effect.succeed<Drafts>([]);
    }
    return mismatch(pin, version, comment)(found);
  });

/**
 * Audits one hash pin by the state of its comment, checking a written version against GitHub or
 * reporting the missing one.
 */
export const audited =
  (pin: Pin) =>
  (state: CommentState): GitHubEffect<Drafts> => {
    if (state.type === "version") {
      return withVersion(pin, state.version, state.comment);
    }
    return withoutVersion(pin, state);
  };

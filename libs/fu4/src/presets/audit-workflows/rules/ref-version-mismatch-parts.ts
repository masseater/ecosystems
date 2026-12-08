import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type {
  Comment,
  Location,
  SymbolicLocation,
} from "#/presets/audit-workflows/finding-model.ts";
import type { GitHubClient, ResolvedRef } from "#/presets/audit-workflows/github.ts";
import {
  annotated,
  concretize,
  primary,
  subfeatureLocation,
  withinText,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { rawVersionOf } from "#/presets/audit-workflows/version.ts";
import { subfeatureOf } from "#/presets/subfeature/index.ts";

/**
 * Number of hex digits a commit hash is shortened to in an annotation.
 * @hime5 fu4.ref-version-mismatch-parts.short-hash-length
 */
const SHORT = 12;

/**
 * Offset the shortened commit hash starts from.
 * @hime5 fu4.ref-version-mismatch-parts.start
 */
const START = 0;

/** What the comments on a uses line say: nothing, something without a version, or a version. */
export type CommentState =
  | { readonly type: "missing" }
  | { readonly type: "unrelated" }
  | { readonly type: "version"; readonly version: string; readonly comment: Comment };

/**
 * Hash-pinned action reference with the GitHub client, repository slug and commit needed to check
 * it.
 */
export interface Pin {
  readonly target: UsesTarget;
  readonly client: GitHubClient;
  readonly slug: string;
  readonly commit: string;
}

/**
 * Reads the first version written in the comments of a uses line, or tells whether the comments are
 * absent or unrelated.
 */
const stateOf = (comments: readonly Comment[]): CommentState =>
  pipe(
    comments,
    Arr.findFirst((comment) =>
      Option.map(rawVersionOf(comment), (version): CommentState => ({
        type: "version",
        version,
        comment,
      })),
    ),
    Option.getOrElse((): CommentState => {
      if (Arr.isReadonlyArrayEmpty(comments)) {
        return { type: "missing" };
      }
      return { type: "unrelated" };
    }),
  );

/** Points at the uses key of an action reference. */
export const usesLocation = (target: UsesTarget): SymbolicLocation =>
  pipe(target.location, withKeys("uses"));

/**
 * Reads the comments on the uses line of an action reference, when the line can be found in the
 * document.
 */
export const commentState = (target: UsesTarget): Option.Option<CommentState> =>
  pipe(
    concretize(target.input.document)(usesLocation(target)),
    Result.getSuccess,
    Option.map(({ concrete }) => stateOf(concrete.comments)),
  );

/** Points at the referenced text on the uses line with an annotation. */
const notedUses = (target: UsesTarget, annotation: string): SymbolicLocation =>
  pipe(usesLocation(target), withinText(target.raw), annotated(annotation));

/** Marks the uses line of a pin as the primary place of a finding, with an annotation. */
export const flagged =
  (annotation: string) =>
  ({ target }: Pin): SymbolicLocation =>
    primary(notedUses(target, annotation));

/** Annotates the uses line with a tag that points at the pinned commit. */
export const suggested =
  (tag: string) =>
  (target: UsesTarget): SymbolicLocation =>
    notedUses(target, `is pointed to by tag ${tag}`);

/** Describes which commit the version in a comment resolves to, or that it resolves to nothing. */
const pointsTo = (found: Option.Option<ResolvedRef>): string =>
  Option.match(found, {
    onNone: () => "points to unknown ref",
    onSome: (ref) => `${ref.kind} points to commit ${Str.slice(START, SHORT)(ref.commit)}`,
  });

/** Version written in a comment on a uses line, with the comment and the target. */
export interface VersionComment {
  readonly target: UsesTarget;
  readonly version: string;
  readonly comment: Comment;
}

/** Points at the version inside its comment and says which commit it really resolves to. */
export const commentLocation =
  ({ target, version, comment }: VersionComment) =>
  (found: Option.Option<ResolvedRef>): Location => {
    const symbolic = pipe(usesLocation(target), primary, annotated(pointsTo(found)));
    const within = subfeatureOf(comment.offset)(version);
    return subfeatureLocation(target.input.document)(symbolic, within);
  };

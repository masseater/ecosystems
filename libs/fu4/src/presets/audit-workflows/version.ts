import { groupOf, groupsOf } from "@r_masseater/node-repo/text";
import { Option, Order, pipe } from "effect";

import type { Comment } from "#/presets/audit-workflows/finding-model.ts";

/**
 * Matches a version comment after a pinned uses, such as "# v4" or "# tag: v4.1.0".
 * @hime5 fu4.version.version-comment-pattern
 */
const VERSION_COMMENT = /^#\s*(?:(?:tag|version|ver)\s*[:=]\s*)?(?<version>\S+)$/u;

/**
 * Matches a comment written by ratchet after pinning an action, such as "#
 * ratchet:actions/checkout@v4".
 * @hime5 fu4.version.ratchet-comment-pattern
 */
const RATCHET_COMMENT = /^#\s*ratchet:[^@]+@(?<version>\S+)$/u;

/**
 * Matches a semantic version with an optional v prefix and optional minor and patch parts.
 * @hime5 fu4.version.version-pattern
 */
const VERSION = /^v?(?<major>\d+)(?:\.(?<minor>\d+))?(?:\.(?<patch>\d+))?$/u;

/**
 * Number used for a minor or patch part a version leaves out, so v4 compares as v4.0.0.
 * @hime5 fu4.version.missing-part
 */
const MISSING = 0;

/** A parsed action version with its original text, compared by major, minor and patch. */
export interface Version {
  readonly raw: string;
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** Takes the version group a comment pattern captures from a text. */
const versionIn = (pattern: RegExp, text: string): Option.Option<string> =>
  groupOf("version")(pattern.exec(text));

/** Reads the version from a ratchet pin comment. */
export const ratchetVersionOf = (raw: string): Option.Option<string> =>
  versionIn(RATCHET_COMMENT, raw);

/** Reads the version from a plain version comment next to a pinned action. */
export const commentVersionOf = (raw: string): Option.Option<string> =>
  versionIn(VERSION_COMMENT, raw);

/** Reads the version text a comment states, preferring a ratchet comment over a plain one. */
export const rawVersionOf = (comment: Comment): Option.Option<string> =>
  Option.orElse(ratchetVersionOf(comment.raw), () => commentVersionOf(comment.raw));

/** Turns a captured version part into a number, counting an absent part as zero. */
const numberOf = (text: string | undefined): number =>
  Option.match(Option.fromNullishOr(text), { onNone: () => MISSING, onSome: Number });

/** Parses version text into major, minor and patch numbers when it is a semantic version. */
export const parseVersion = (raw: string): Option.Option<Version> =>
  pipe(
    groupsOf(VERSION)(raw),
    Option.map((groups) => ({
      raw,
      major: numberOf(groups["major"]),
      minor: numberOf(groups["minor"]),
      patch: numberOf(groups["patch"]),
    })),
  );

/** Parses the version that a comment beside a uses line states. */
export const versionOfComment = (comment: Comment): Option.Option<Version> =>
  pipe(rawVersionOf(comment), Option.flatMap(parseVersion));

/** Orders versions by major, then minor, then patch. */
const versionOrder: Order.Order<Version> = Order.combineAll([
  Order.mapInput(Order.Number, (version: Version) => version.major),
  Order.mapInput(Order.Number, (version: Version) => version.minor),
  Order.mapInput(Order.Number, (version: Version) => version.patch),
]);

/** Tells whether a version is equal to or newer than a minimum. */
export const isAtLeast =
  (minimum: Version) =>
  (version: Version): boolean =>
    Order.isGreaterThanOrEqualTo(versionOrder)(version, minimum);

/** Tells whether a version is older than a limit. */
export const isBefore =
  (limit: Version) =>
  (version: Version): boolean =>
    Order.isLessThan(versionOrder)(version, limit);

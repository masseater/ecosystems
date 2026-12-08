import { groupOf, groupsOf } from "@r_masseater/node-repo/text";
import { Option, Order, pipe } from "effect";

import type { Comment } from "#/presets/audit-workflows/finding-model.ts";

/** @hime5 fu4.version.version-comment-pattern */
const VERSION_COMMENT = /^#\s*(?:(?:tag|version|ver)\s*[:=]\s*)?(?<version>\S+)$/u;

/** @hime5 fu4.version.ratchet-comment-pattern */
const RATCHET_COMMENT = /^#\s*ratchet:[^@]+@(?<version>\S+)$/u;

/** @hime5 fu4.version.version-pattern */
const VERSION = /^v?(?<major>\d+)(?:\.(?<minor>\d+))?(?:\.(?<patch>\d+))?$/u;

/** @hime5 fu4.version.missing-part */
const MISSING = 0;

/** @hime5 fu4.version.version */
export interface Version {
  readonly raw: string;
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

const versionIn = (pattern: RegExp, text: string): Option.Option<string> =>
  groupOf("version")(pattern.exec(text));

export const ratchetVersionOf = (raw: string): Option.Option<string> =>
  versionIn(RATCHET_COMMENT, raw);

export const commentVersionOf = (raw: string): Option.Option<string> =>
  versionIn(VERSION_COMMENT, raw);

export const rawVersionOf = (comment: Comment): Option.Option<string> =>
  Option.orElse(ratchetVersionOf(comment.raw), () => commentVersionOf(comment.raw));

const numberOf = (text: string | undefined): number =>
  Option.match(Option.fromNullishOr(text), { onNone: () => MISSING, onSome: Number });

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

export const versionOfComment = (comment: Comment): Option.Option<Version> =>
  pipe(rawVersionOf(comment), Option.flatMap(parseVersion));

const versionOrder: Order.Order<Version> = Order.combineAll([
  Order.mapInput(Order.Number, (version: Version) => version.major),
  Order.mapInput(Order.Number, (version: Version) => version.minor),
  Order.mapInput(Order.Number, (version: Version) => version.patch),
]);

export const isAtLeast =
  (minimum: Version) =>
  (version: Version): boolean =>
    Order.isGreaterThanOrEqualTo(versionOrder)(version, minimum);

export const isBefore =
  (limit: Version) =>
  (version: Version): boolean =>
    Order.isLessThan(versionOrder)(version, limit);

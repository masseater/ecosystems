import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Unreadable } from "#/document/index.ts";

/** @hime5 injection-bisect.attachments.not-read */
const ATTACHMENT_NOT_READ = "attachment is not read";

/** @hime5 injection-bisect.attachments.unnamed */
const UNNAMED = "attachment";

/** @hime5 injection-bisect.attachments.first-index */
const FIRST_INDEX = 1;

/** @hime5 injection-bisect.attachments.names */
export type AttachmentNames = readonly (string | null | undefined)[];

const nameOf = (names: AttachmentNames, index: number): string =>
  pipe(
    names,
    Arr.map((name) => Option.fromNullishOr(name)),
    Arr.getSomes,
    Arr.map(Str.trim),
    Arr.findFirst(Str.isNonEmpty),
    Option.getOrElse(() => `${UNNAMED} ${(index + FIRST_INDEX).toString()}`),
  );

export const attachmentUnreadablesOf = (
  attachments: readonly Readonly<{ readonly names: AttachmentNames }>[],
): readonly Unreadable[] =>
  pipe(
    attachments,
    Arr.map(({ names }, index) => ({
      name: nameOf(names, index),
      reason: ATTACHMENT_NOT_READ,
    })),
  );

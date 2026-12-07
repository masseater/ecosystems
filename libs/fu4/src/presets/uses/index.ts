import { afterPrefix } from "@r_masseater/path-kit";
import { Option, String as Str } from "effect";

import { quote } from "#/presets/text/index.ts";

/**
 * Prefix of a uses reference to an action in the same repository relative to the checkout.
 * @hime5 fu4.uses.local
 */
const LOCAL = "./";

/**
 * Prefix of a uses reference to the repository of the running workflow, at the commit being run.
 * @hime5 fu4.uses.self-repository
 */
const SELF_REPOSITORY = "$/";

/** Reads the path inside the repository that a local or self repository reference points to. */
export const localPath = (spec: string): Option.Option<string> =>
  Option.orElse(afterPrefix(LOCAL)(spec), () => afterPrefix(SELF_REPOSITORY)(spec));

/** Tells whether a self repository reference wrongly names a ref, which it cannot have. */
export const isSelfReferenceWithRef = (spec: string): boolean =>
  Option.exists(afterPrefix(SELF_REPOSITORY)(spec), Str.includes("@"));

/** Message reported when a self repository reference names a ref. */
export const selfReferenceError = (spec: string): string =>
  `self repository reference ${quote(spec)} must not include @{ref}. "$/" always resolves to the commit of the running workflow. see https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsuses`;

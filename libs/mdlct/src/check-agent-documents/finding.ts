import type { Report } from "@r_masseater/y8/rules";

/**
 * Names of the skill document checks, which a finding is reported under.
 * @internal
 */
export type RuleId =
  | "frontmatter"
  | "document-frontmatter"
  | "name-matches-directory"
  | "reference-form"
  | "reference-target"
  | "heading-form"
  | "empty-prerequisites"
  | "unreachable-document"
  | "absolute-path"
  | "unpinned-url"
  | "unarchived-url";

/**
 * Problem found in a skill document, tagged with the check that found it.
 * @internal
 */
export interface Finding extends Report {
  readonly rule: RuleId;
}

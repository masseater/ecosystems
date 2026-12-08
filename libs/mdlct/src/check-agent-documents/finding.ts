import type { Report } from "@r_masseater/y8/rules";

/**
 * @hime5 mdlct.finding.rule-id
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
 * @hime5 mdlct.finding.finding
 * @internal
 */
export interface Finding extends Report {
  readonly rule: RuleId;
}

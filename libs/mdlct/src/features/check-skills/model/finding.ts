/** @internal */
export type RuleId =
  | "frontmatter"
  | "name-matches-directory"
  | "reference-form"
  | "reference-target"
  | "heading-form"
  | "empty-prerequisites"
  | "link-target"
  | "absolute-path"
  | "unpinned-url"
  | "unarchived-url";

/** @internal */
export interface Finding {
  readonly rule: RuleId;
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

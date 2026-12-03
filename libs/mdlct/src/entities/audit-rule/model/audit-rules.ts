/** @internal */
export interface AuditRule {
  readonly id: string;
  readonly question: string;
  readonly message: string;
}

/** @internal */
export const AUDIT_RULES: readonly AuditRule[] = [
  {
    id: "unmarked-skill-reference",
    question:
      "Does this SKILL.md send the reader to another agent skill by its name without writing the reference as <skill:package#skill>? Count a skill name in prose, in backticks, or written as plugin:skill. Do not count the skill's own name, names inside a code block that shows an example, or a name that refers to a command, a package or a file rather than to a skill.",
    message: "Write the reference to the other skill as <skill:package#skill>.",
  },
];

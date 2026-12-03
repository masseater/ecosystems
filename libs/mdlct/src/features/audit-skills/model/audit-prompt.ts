import { Array as Arr, Schema, pipe } from "effect";

import type { AuditRule } from "#/entities/audit-rule/index.ts";

/** @internal */
export const AuditAnswerSchema = Schema.Struct({
  verdict: Schema.Literals(["violation", "pass", "unknown"]),
  quotes: Schema.Array(Schema.String),
  reason: Schema.String,
});

/** @internal */
export type AuditAnswer = typeof AuditAnswerSchema.Type;

/** @internal */
export const AUDIT_SCHEMA = Schema.toJsonSchemaDocument(AuditAnswerSchema).schema;

/** @internal */
export const AUDIT_PROMPT_VERSION = 1;

/** @internal */
export interface AuditInput {
  readonly rule: AuditRule;
  readonly text: string;
  readonly skills: readonly string[];
}

/** @internal */
export const promptOf = ({ rule, text, skills }: AuditInput): string =>
  pipe(
    [
      "Judge one rule against one SKILL.md.",
      `Rule: ${rule.question}`,
      "Skills that exist, as package#skill:",
      pipe(
        skills,
        Arr.map((skill) => `- ${skill}`),
        Arr.join("\n"),
      ),
      "The SKILL.md:",
      "<skill-md>",
      text,
      "</skill-md>",
      'Answer "violation" when the SKILL.md breaks the rule, "pass" when it does not, and "unknown" when you cannot decide.',
      "For a violation, copy each offending line fragment from the SKILL.md into quotes exactly as written. Leave quotes empty otherwise.",
      "Give the reason in one sentence.",
    ],
    Arr.join("\n"),
  );

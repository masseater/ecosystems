import type { AgentQuery } from "@r_masseater/masseater-utils/agent-query";
import { Array as Arr, Effect, Order, String as Str, pipe } from "effect";

import { AUDIT_RULES } from "#/entities/audit-rule/index.ts";
import { readRepository } from "#/entities/skill/index.ts";

import { auditSkill } from "./audit-skill.ts";
import type { AuditFinding } from "./audit-skill.ts";

const AUDIT_CONCURRENCY = 4;

const byPlace = Order.combine(
  Order.mapInput(Order.String, (finding: AuditFinding) => finding.file),
  Order.mapInput(Order.Number, (finding: AuditFinding) => finding.line),
);

/** @internal */
export const auditRepository = Effect.fn("auditRepository")(function* auditRepository(
  query: AgentQuery,
  root: string,
  cache: string,
) {
  const { skills, repository } = yield* readRepository(root);
  const known = pipe(
    [...repository.skills],
    Arr.sortWith((skill) => skill, Str.Order),
  );
  const pairs = pipe(
    skills,
    Arr.flatMap((skill) =>
      pipe(
        AUDIT_RULES,
        Arr.map((rule) => ({ skill, rule })),
      ),
    ),
  );
  const found = yield* Effect.forEach(
    pairs,
    ({ skill, rule }) =>
      auditSkill({
        query,
        cache,
        target: { file: skill.file, directory: root },
        input: { rule, text: skill.text, skills: known },
      }),
    { concurrency: AUDIT_CONCURRENCY },
  );
  return pipe(
    found,
    Arr.flatten,
    Arr.sortWith((finding) => finding, byPlace),
  );
});

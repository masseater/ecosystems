import type { AgentQuery } from "@r_masseater/masseater-utils/agent-query";
import { Array as Arr, Effect, FileSystem, Path, Schema, String as Str, pipe } from "effect";

import { AUDIT_RULES } from "#/entities/audit-rule/index.ts";

import { auditRepository } from "./audit-repository.ts";

const ExpectedFiles = Schema.String.pipe(Schema.Array, Schema.fromJsonString);

/** @internal */
export interface FixtureMismatch {
  readonly rule: string;
  readonly missed: readonly string[];
  readonly unexpected: readonly string[];
}

interface RuleRun {
  readonly query: AgentQuery;
  readonly fixtures: string;
  readonly cache: string;
  readonly rule: string;
}

const auditRule = Effect.fn("auditRule")(function* auditRule({
  query,
  fixtures,
  cache,
  rule,
}: RuleRun) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.join(fixtures, rule);
  const text = yield* fs.readFileString(path.join(directory, "expected.json"));
  const expected = yield* Schema.decodeEffect(ExpectedFiles)(text);
  const findings = yield* auditRepository(query, directory, cache);
  const reported = pipe(
    findings,
    Arr.filter((finding) => finding.rule === rule),
    Arr.map((finding) => finding.file),
    Arr.dedupe,
    Arr.sortWith((file) => file, Str.Order),
  );
  return {
    rule,
    missed: pipe(expected, Arr.difference(reported)),
    unexpected: pipe(reported, Arr.difference(expected)),
  };
});

/** @internal */
export const auditFixtures = Effect.fn("auditFixtures")(function* auditFixtures(
  query: AgentQuery,
  fixtures: string,
  cache: string,
) {
  const results = yield* Effect.forEach(
    AUDIT_RULES,
    (rule) => auditRule({ query, fixtures, cache, rule: rule.id }),
    { concurrency: 1 },
  );
  return pipe(
    results,
    Arr.filter(
      (result) =>
        Arr.isReadonlyArrayNonEmpty(result.missed) ||
        Arr.isReadonlyArrayNonEmpty(result.unexpected),
    ),
  );
});

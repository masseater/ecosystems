import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import type { AgentQuery } from "@r_masseater/masseater-utils/agent-query";
import { Array as Arr, Effect, FileSystem, Layer, Option, Ref, pipe } from "effect";
import { Digest } from "effect/crypto";
import { expect } from "vite-plus/test";

import { AUDIT_RULES } from "#/entities/audit-rule/index.ts";
import type { AuditRule } from "#/entities/audit-rule/index.ts";

import { auditSkill } from "./audit-skill.ts";
import type { AuditFinding } from "./audit-skill.ts";

const TEXT = "# sample\n\nLoad the write-prose skill first.\n";
const QUOTED_LINE = 3;
const ONE_CALL = 1;
const TWO_CALLS = 2;
const ONE_FINDING = 1;
const NO_CALLS = 0;

const target = { file: "skills/sample/SKILL.md", directory: "." };

const ruleOf = (rules: readonly AuditRule[]): AuditRule =>
  pipe(
    Arr.head(rules),
    Option.getOrThrowWith(() => new Error("no audit rule")),
  );

const input = { rule: ruleOf(AUDIT_RULES), text: TEXT, skills: ["pkg#write-prose"] };

const countingQuery =
  (calls: Ref.Ref<number>, answer: unknown): AgentQuery =>
  () =>
    Ref.update(calls, (count) => count + ONE_CALL).pipe(Effect.as(answer));

const failingQuery: AgentQuery = () => Effect.fail("no credentials");

const firstMessage = (findings: readonly AuditFinding[]): string =>
  pipe(
    Arr.head(findings),
    Option.map((finding) => finding.message),
    Option.getOrElse(() => ""),
  );

const audited = Effect.fn("audited")(function* audited(query: AgentQuery) {
  const fs = yield* FileSystem.FileSystem;
  const cache = yield* fs.makeTempDirectoryScoped();
  const first = yield* auditSkill({ query, cache, target, input });
  yield* auditSkill({ query, cache, target, input });
  return first;
});

const reportsQuotedLines = Effect.gen(function* reportsQuotedLines() {
  const calls = yield* Ref.make(NO_CALLS);
  const findings = yield* audited(
    countingQuery(calls, {
      verdict: "violation",
      quotes: ["the write-prose skill"],
      reason: "it names a skill in prose",
    }),
  );

  expect(findings).toHaveLength(ONE_FINDING);
  expect(
    pipe(
      findings,
      Arr.map((finding) => finding.line),
    ),
  ).toStrictEqual([QUOTED_LINE]);
}).pipe(Effect.scoped);

const reusesDecidedAnswers = Effect.gen(function* reusesDecidedAnswers() {
  const calls = yield* Ref.make(NO_CALLS);
  yield* audited(countingQuery(calls, { verdict: "pass", quotes: [], reason: "fine" }));

  const count = yield* Ref.get(calls);

  expect(count).toBe(ONE_CALL);
}).pipe(Effect.scoped);

const asksAgainWhenUndecided = Effect.gen(function* asksAgainWhenUndecided() {
  const calls = yield* Ref.make(NO_CALLS);
  const findings = yield* audited(
    countingQuery(calls, { verdict: "unknown", quotes: [], reason: "unsure" }),
  );

  const count = yield* Ref.get(calls);

  expect(firstMessage(findings)).toContain("undecided");
  expect(count).toBe(TWO_CALLS);
}).pipe(Effect.scoped);

const reportsFailedQueries = Effect.gen(function* reportsFailedQueries() {
  const findings = yield* audited(failingQuery);

  expect(firstMessage(findings)).toContain("no credentials");
}).pipe(Effect.scoped);

layer(Layer.mergeAll(nodeServices, Digest.layerWebCrypto))("auditSkill", (it) => {
  it.effect("reports the line of each quoted fragment", () => reportsQuotedLines);

  it.effect("does not ask again for an answer it already decided", () => reusesDecidedAnswers);

  it.effect("asks again when the last answer was undecided", () => asksAgainWhenUndecided);

  it.effect("reports a failed query as undecided", () => reportsFailedQueries);
});

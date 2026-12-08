import { Array as Arr, Effect, Option, Result, Schema, String as Str, pipe } from "effect";

import { defineRule } from "#/rule/index.ts";
import type { RuleContext } from "#/rule/index.ts";

import type { Audit } from "./audit.ts";
import { AUDITS } from "./concerns/index.ts";
import type { Finding } from "./finding-model.ts";
import { primaryLocation } from "./finding.ts";
import type { AuditInput } from "./input-model.ts";
import { inputOf } from "./input.ts";
import { findingsOf } from "./run.ts";
import { settingsOf } from "./settings.ts";
import type { ZizmorSettings } from "./settings.ts";

/** @hime5 fu4.test.conformance-support.expected-finding */
export const ExpectedFinding = Schema.Struct({
  ident: Schema.String,
  line: Schema.Finite,
  column: Schema.Finite,
  annotation: Schema.String,
  severity: Schema.String,
  confidence: Schema.String,
  persona: Schema.String,
});

export type Expected = typeof ExpectedFinding.Type;

/** @hime5 fu4.test.conformance-support.probe-message */
const ProbeMessage = Schema.fromJsonString(
  Schema.Struct({
    audit: Schema.String,
    index: Schema.Finite,
    offset: Schema.Finite,
    finding: ExpectedFinding,
  }),
);

/** @hime5 fu4.test.conformance.one-based */
const ONE_BASED = 1;

/** @hime5 fu4.test.conformance.first */
const FIRST = 1;

/** @hime5 fu4.test.conformance-support.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

const titled = (word: string): string => Str.capitalize(word);

const rendered = (found: Finding): Expected => {
  const location = primaryLocation(found);
  return {
    ident: found.ident,
    line: location.concrete.start.row + ONE_BASED,
    column: location.concrete.start.column + ONE_BASED,
    annotation: location.symbolic.annotation,
    severity: titled(found.severity),
    confidence: titled(found.confidence),
    persona: titled(found.persona),
  };
};

const encodeMessage = (message: typeof ProbeMessage.Type): string =>
  Result.getOrThrow(Schema.encodeResult(ProbeMessage)(message));

/** @hime5 fu4.test.conformance.known-audits */
const KNOWN_AUDITS = pipe(
  AUDITS,
  Arr.map((audit) => audit.ident),
);

export const probedOf = (message: string): typeof ProbeMessage.Type =>
  Result.getOrThrow(Schema.decodeResult(ProbeMessage)(message));

export const expectedOf = (message: string): Expected => probedOf(message).finding;

const reportedBy =
  (context: RuleContext, audit: Audit) =>
  (findings: readonly Finding[]): void => {
    for (const [index, found] of findings.entries()) {
      const message = encodeMessage({
        audit: audit.ident,
        index,
        offset: primaryLocation(found).concrete.startOffset,
        finding: rendered(found),
      });
      context.report({ line: FIRST, column: FIRST, message });
    }
  };

const reportAll =
  (context: RuleContext, settings: ZizmorSettings, input: AuditInput) =>
  (audit: Audit): Effect.Effect<void> =>
    findingsOf(audit)({
      input,
      settings,
      project: context.project,
      parseScript: context.parseScript,
      github: Option.none(),
    }).pipe(Effect.map(reportedBy(context, audit)));

/** @hime5 fu4.test.conformance.probe */
export const probe = defineRule({
  meta: {
    description: "Runs every ported zizmor audit",
    kinds: ["workflow", "action", "dependabot", "pre-commit"],
  },
  check: (context: RuleContext) => {
    const settings = settingsOf(KNOWN_AUDITS)(context.settings);
    if (Result.isFailure(settings)) {
      return Effect.void;
    }
    const inputs = Option.toArray(inputOf(context.kind)(context.filename)(context.source));
    return Effect.forEach(
      inputs,
      (input) => Effect.forEach(AUDITS, reportAll(context, settings.success, input), SEQUENTIAL),
      SEQUENTIAL,
    );
  },
});

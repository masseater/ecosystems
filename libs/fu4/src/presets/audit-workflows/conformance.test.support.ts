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

/** Finding as zizmor prints it, which the conformance tests compare the port's findings against. */
export const ExpectedFinding = Schema.Struct({
  ident: Schema.String,
  line: Schema.Finite,
  column: Schema.Finite,
  annotation: Schema.String,
  severity: Schema.String,
  confidence: Schema.String,
  persona: Schema.String,
});

/** Finding in the form zizmor's own output uses. */
export type Expected = typeof ExpectedFinding.Type;

/**
 * JSON payload the probe rule reports, carrying the audit, the finding's order and offset and the
 * rendered finding.
 */
const ProbeMessage = Schema.fromJsonString(
  Schema.Struct({
    audit: Schema.String,
    index: Schema.Finite,
    offset: Schema.Finite,
    finding: ExpectedFinding,
  }),
);

/**
 * Offset that turns zero-based rows and columns into the one-based ones zizmor prints.
 * @hime5 fu4.test.conformance.one-based
 */
const ONE_BASED = 1;

/**
 * Line and column every probe report is attached to, since the real location travels in the
 * message.
 * @hime5 fu4.test.conformance.first
 */
const FIRST = 1;

/**
 * Runs audits one at a time so findings are reported in a stable order.
 * @hime5 fu4.test.conformance-support.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/** Capitalizes a severity, confidence or persona the way zizmor prints it. */
const titled = (word: string): string => Str.capitalize(word);

/** Converts a ported finding into the form zizmor prints. */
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

/** Packs a probe result into the message text a report carries. */
const encodeMessage = (message: typeof ProbeMessage.Type): string =>
  Result.getOrThrow(Schema.encodeResult(ProbeMessage)(message));

/**
 * Identifiers of every ported audit, used to validate the zizmor settings.
 * @hime5 fu4.test.conformance.known-audits
 */
const KNOWN_AUDITS = pipe(
  AUDITS,
  Arr.map((audit) => audit.ident),
);

/** Unpacks the probe result a report message carries. */
export const probedOf = (message: string): typeof ProbeMessage.Type =>
  Result.getOrThrow(Schema.decodeResult(ProbeMessage)(message));

/** Unpacks the zizmor-shaped finding a report message carries. */
export const expectedOf = (message: string): Expected => probedOf(message).finding;

/** Reports each finding of an audit as a probe message. */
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

/** Runs one audit over an input and reports its findings. */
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

/**
 * Test rule that runs every ported zizmor audit and reports each finding so it can be compared with
 * zizmor's output.
 * @hime5 fu4.test.conformance.probe
 */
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

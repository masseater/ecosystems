import { Array as Arr, Record as Rec, pipe } from "effect";

import type { Plugin } from "#/config/index.ts";
import { definePlugin } from "#/rule/index.ts";

import type { Audit } from "./audit.ts";
import { AUDITS, CONCERNS } from "./concerns/index.ts";
import type { Concern } from "./concerns/index.ts";
import { auditRule } from "./rule.ts";
import { settingsOf } from "./settings.ts";

const identsOf = (audits: readonly Audit[]): readonly string[] =>
  pipe(
    audits,
    Arr.map((audit) => audit.ident),
  );

const rulesOf = (audits: readonly Audit[]): Plugin["rules"] => {
  const ruleOf = auditRule(settingsOf(identsOf(audits)));
  return Rec.fromEntries(
    pipe(
      audits,
      Arr.map((audit) => [audit.ident, ruleOf(audit)] as const),
    ),
  );
};

/** @hime5 fu4.audit-workflows.zizmor-plugin Lint plugin that runs every ported zizmor audit against GitHub Actions workflows. */
export const zizmorPlugin = definePlugin({ rules: rulesOf(AUDITS) });

/** @hime5 fu4.audit-workflows.zizmor-concerns Audit identifiers grouped by the concern they guard against, so presets can turn on one area of workflow security at a time. */
export const ZIZMOR_CONCERNS: Readonly<Record<Concern, readonly string[]>> = pipe(
  CONCERNS,
  Rec.map(identsOf),
);

export type { Concern } from "./concerns/index.ts";
export type { Confidence, Persona, Severity } from "./finding-model.ts";

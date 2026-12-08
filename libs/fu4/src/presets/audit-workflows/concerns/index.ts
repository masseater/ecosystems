import { Array as Arr, Record as Rec } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";

import { CONFIG } from "./config.ts";
import { CREDENTIALS } from "./credentials.ts";
import { INJECTION } from "./injection.ts";
import { REFERENCES } from "./references.ts";
import { SUPPLY_CHAIN } from "./supply-chain.ts";
import { WORKFLOW } from "./workflow.ts";

/** @hime5 fu4.audit-workflows.concerns Zizmor audits grouped by the kind of risk they look for, so a preset can turn on one group. */
export const CONCERNS = {
  injection: INJECTION,
  "supply-chain": SUPPLY_CHAIN,
  references: REFERENCES,
  credentials: CREDENTIALS,
  workflow: WORKFLOW,
  config: CONFIG,
} as const satisfies Readonly<Record<string, readonly Audit[]>>;

export type Concern = keyof typeof CONCERNS;

/** @hime5 fu4.audit-workflows.audits Every zizmor audit fu4 runs, across all groups. */
export const AUDITS: readonly Audit[] = Arr.flatten(Rec.values(CONCERNS));

import { Option, Result, Schema } from "effect";

import type { Capability } from "#/presets/audit-workflows/step.ts";
import rows from "#/presets/upstream/zizmor/context-capabilities.json" with { type: "json" };

/**
 * Shape of the zizmor table that pairs each GitHub Actions context pattern with how much of its
 * value an attacker can control.
 */
const Rows = Schema.Array(
  Schema.Tuple([Schema.String, Schema.Literals(["arbitrary", "structured", "fixed"])]),
);

/**
 * Lookup from a context pattern to the attacker control over its value, decoded once from the
 * vendored zizmor table.
 * @hime5 fu4.capabilities.context-capabilities
 */
const CAPABILITIES: ReadonlyMap<string, Capability> = new Map(
  Result.getOrThrow(Schema.decodeUnknownResult(Rows)(rows)),
);

/**
 * Finds how far an attacker can steer the value of an expression context, so template injection
 * audits can judge its risk.
 */
export const capabilityOf = (pattern: string): Option.Option<Capability> =>
  Option.fromNullishOr(CAPABILITIES.get(pattern));

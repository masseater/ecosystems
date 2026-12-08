import { Option, Result, Schema } from "effect";

import type { Capability } from "#/presets/audit-workflows/step.ts";
import rows from "#/presets/upstream/zizmor/context-capabilities.json" with { type: "json" };

const Rows = Schema.Array(
  Schema.Tuple([Schema.String, Schema.Literals(["arbitrary", "structured", "fixed"])]),
);

/** @hime5 fu4.capabilities.context-capabilities Lookup from a context pattern to the attacker control over its value, decoded once from the vendored zizmor table. */
const CAPABILITIES: ReadonlyMap<string, Capability> = new Map(
  Result.getOrThrow(Schema.decodeUnknownResult(Rows)(rows)),
);

export const capabilityOf = (pattern: string): Option.Option<Capability> =>
  Option.fromNullishOr(CAPABILITIES.get(pattern));

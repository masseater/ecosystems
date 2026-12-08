import { Option, Result, Schema } from "effect";

import type { Capability } from "#/presets/audit-workflows/step.ts";
import rows from "#/presets/upstream/zizmor/context-capabilities.json" with { type: "json" };

/** @hime5 fu4.capabilities.rows */
const Rows = Schema.Array(
  Schema.Tuple([Schema.String, Schema.Literals(["arbitrary", "structured", "fixed"])]),
);

/** @hime5 fu4.capabilities.context-capabilities */
const CAPABILITIES: ReadonlyMap<string, Capability> = new Map(
  Result.getOrThrow(Schema.decodeUnknownResult(Rows)(rows)),
);

export const capabilityOf = (pattern: string): Option.Option<Capability> =>
  Option.fromNullishOr(CAPABILITIES.get(pattern));

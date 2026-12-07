import { Effect } from "effect";

import { effect2rs } from "#/effect2rs.ts";
import type { UnsupportedSchema } from "#/effect2rs.ts";

const HEADER = "// test";

export const rustWith =
  (derive: readonly string[]) =>
  (definitions: Readonly<Record<string, unknown>>): Effect.Effect<string, UnsupportedSchema> =>
    effect2rs({ definitions, header: HEADER, derive });

export const rust = rustWith([]);

export const failure = (
  definitions: Readonly<Record<string, unknown>>,
): Effect.Effect<UnsupportedSchema, string> =>
  Effect.flip(effect2rs({ definitions, header: HEADER }));

import { Effect } from "effect";

import { effect2rs } from "#/effect2rs.ts";
import type { UnsupportedSchema } from "#/effect2rs.ts";

/**
 * Fixed header line put at the top of every generated Rust source in the tests, so expected outputs
 * stay short.
 * @hime5 node-repo.test.effect2rs.header
 */
const HEADER = "// test";

/**
 * Generates Rust source for schema definitions with the given extra derives, for tests that compare
 * the emitted code.
 */
export const rustWith =
  (derive: readonly string[]) =>
  (definitions: Readonly<Record<string, unknown>>): Effect.Effect<string, UnsupportedSchema> =>
    effect2rs({ definitions, header: HEADER, derive });

/** Generates Rust source for schema definitions with no extra derives. */
export const rust = rustWith([]);

/**
 * Runs Rust generation on definitions expected to be unsupported and returns the error it raises.
 */
export const failure = (
  definitions: Readonly<Record<string, unknown>>,
): Effect.Effect<UnsupportedSchema, string> =>
  Effect.flip(effect2rs({ definitions, header: HEADER }));

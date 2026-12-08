import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { EMPTY_ACTION, EMPTY_RUNS } from "#/presets/action/types.ts";
import type { ActionInput, ActionMetadata } from "#/presets/action/types.ts";
import data from "#/presets/upstream/popular-actions.json" with { type: "json" };

/**
 * Entry of the bundled list of well-known actions, holding their inputs, outputs and runner without
 * fetching them.
 */
interface PopularAction {
  readonly name: string;
  readonly inputs: Readonly<Record<string, ActionInput>>;
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly skipInputs: boolean;
  readonly skipOutputs: boolean;
  readonly using: string;
}

/**
 * Well-known actions by their uses spec, so workflow checks can verify inputs and outputs without
 * fetching action.yml.
 * @hime5 fu4.action-popular.actions
 */
const ACTIONS: Readonly<Record<string, PopularAction>> = data.actions;

/**
 * Uses specs of well-known actions pinned to a version whose runner GitHub no longer supports.
 * @hime5 fu4.action-popular.outdated
 */
export const OUTDATED = new Set<string>(data.outdated);

/**
 * Builds action metadata from a well-known action entry, keying inputs and outputs by lowercase
 * name since GitHub matches them case-insensitively.
 */
const metadataOf = (action: PopularAction): ActionMetadata => ({
  ...EMPTY_ACTION,
  name: action.name,
  inputs: Rec.fromEntries(
    pipe(
      Rec.values(action.inputs),
      Arr.map((input) => [Str.toLowerCase(input.name), input] as const),
    ),
  ),
  outputs: Rec.fromEntries(
    pipe(
      Rec.keys(action.outputs),
      Arr.map((name) => [Str.toLowerCase(name), name] as const),
    ),
  ),
  skipInputs: action.skipInputs,
  skipOutputs: action.skipOutputs,
  runs: { ...EMPTY_RUNS, using: action.using },
});

/** Looks up the metadata of a well-known action by its uses spec. */
export const popular = (spec: string): Option.Option<ActionMetadata> =>
  Option.map(Rec.get(ACTIONS, spec), metadataOf);

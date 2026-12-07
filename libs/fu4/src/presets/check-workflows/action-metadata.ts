import { Array as Arr, Record as Rec, String as Str, pipe } from "effect";

import { joinPath } from "#/presets/action/index.ts";
import { quote } from "#/presets/text/index.ts";
import data from "#/presets/upstream/action.json" with { type: "json" };

import { DOCS, checkRuns } from "./action-runs.ts";
import type { Local } from "./action-runs.ts";

/**
 * Feather icon names GitHub accepts for an action's branding, from the upstream action data.
 * @hime5 fu4.action-metadata.branding-icons
 */
const ICONS: readonly string[] = data.icons;

/**
 * Badge colors GitHub accepts for an action's branding, from the upstream action data.
 * @hime5 fu4.action-metadata.branding-colors
 */
const COLORS: readonly string[] = data.colors;

/**
 * Tells whether a non-empty metadata value is missing from the list GitHub supports, compared
 * case-insensitively.
 */
const isUnknown = (value: string, known: readonly string[]): boolean =>
  Str.isNonEmpty(value) && !Arr.contains(known, Str.toLowerCase(value));

/** Reports a branding icon or color in action metadata that GitHub would not recognize. */
const checkBranding = (local: Local, name: string, path: string): void => {
  const { branding } = local.action.metadata;
  if (isUnknown(branding.icon, ICONS)) {
    local.fail(
      local.uses,
      `incorrect icon name ${quote(branding.icon)} at branding.icon in metadata of ${name} action at ${path}. see the official document to know the exhaustive list of supported icons: ${DOCS}#brandingicon`,
    );
  }
  if (isUnknown(branding.color, COLORS)) {
    local.fail(
      local.uses,
      `incorrect color ${quote(branding.color)} at branding.icon in metadata of ${name} action at ${path}. see the official document to know the exhaustive list of supported colors: ${DOCS}#brandingcolor`,
    );
  }
};

/**
 * Reports deprecated action inputs whose metadata gives no message telling users what to use
 * instead.
 */
const checkDeprecations = (local: Local, name: string, path: string): void => {
  const silent = pipe(
    Rec.values(local.action.metadata.inputs),
    Arr.filter((input) => input.deprecated && Str.isEmpty(input.deprecationMessage)),
  );
  for (const input of silent) {
    local.fail(
      local.uses,
      `input ${quote(input.name)} is deprecated but "deprecationMessage" is empty in metadata of ${name} action at ${path}`,
    );
  }
};

/**
 * Validates a local action's metadata file: required name and description, branding, deprecated
 * inputs and the runs section.
 */
export const checkMetadata = (local: Local): void => {
  const { metadata } = local.action;
  const path = quote(joinPath(local.action.shown)(local.action.file));
  if (Str.isEmpty(metadata.name)) {
    local.fail(local.uses, `name is required in action metadata ${path}`);
  }
  const name = quote(metadata.name);
  if (Str.isEmpty(metadata.description)) {
    local.fail(local.uses, `description is required in metadata of ${name} action at ${path}`);
  }
  checkBranding(local, name, path);
  checkDeprecations(local, name, path);
  checkRuns(local);
};

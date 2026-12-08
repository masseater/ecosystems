import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { RepositoryUses } from "#/presets/audit-workflows/common-model.ts";
import { displayEnv } from "#/presets/audit-workflows/common.ts";
import { asBare, extracted } from "#/presets/audit-workflows/expressions.ts";
import type { Persona } from "#/presets/audit-workflows/finding-model.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { COMMIT, usesMatches } from "#/presets/audit-workflows/uses.ts";
import { isAtLeast, parseVersion } from "#/presets/audit-workflows/version.ts";

/**
 * First actions/checkout major version that no longer leaves credentials where an uploaded artifact
 * can pick them up.
 * @hime5 fu4.artipacked-steps.v6
 */
const V6 = Option.getOrThrow(parseVersion("v6"));

/** Recognizes a step that uses actions/checkout. */
const isCheckout = usesMatches("actions/checkout");

/** Recognizes a step that uses actions/upload-artifact. */
const isUpload = usesMatches("actions/upload-artifact");

/**
 * A checkout step with how strictly its credential persistence is audited and whether its version
 * is past the fix.
 */
export interface Checkout {
  readonly step: StepView;
  readonly uses: RepositoryUses;
  readonly persona: Persona;
  readonly modern: Option.Option<boolean>;
}

/**
 * Tells whether a checkout version tag is at or past the one that stopped exposing credentials,
 * when the tag is a version.
 */
export const isModernTag = (tag: string): Option.Option<boolean> =>
  Option.map(parseVersion(tag), (version) => isAtLeast(V6)(version));

/** Tells whether a checkout reference is a modern version, leaving commit pins undecided. */
const isModern = (uses: RepositoryUses): Option.Option<boolean> => {
  if (COMMIT.test(uses.gitRef)) {
    return Option.none();
  }
  return isModernTag(uses.gitRef);
};

/** Splits a multi-line upload path into its patterns, dropping blank and comment lines. */
export const splitPatterns = (patterns: string): readonly string[] =>
  pipe(
    Str.split("\n")(patterns),
    Arr.map(Str.trim),
    Arr.filter((line) => Str.isNonEmpty(line) && !Str.startsWith("#")(line)),
  );

/**
 * Relative paths that upload the whole checkout, credentials included.
 * @hime5 fu4.artipacked-steps.dots
 */
const DOTS = new Set([".", "./", "..", "../"]);

/** Tells whether an upload path covers the workspace root, where persisted credentials live. */
const isDangerousPath = (path: string): boolean => {
  if (DOTS.has(path)) {
    return true;
  }
  const expr = extracted(path);
  return expr.fenced && Str.includes("github.workspace")(asBare(expr));
};

/**
 * Maps the persist-credentials input to the audit persona at which leaving credentials is reported,
 * or none when it is turned off.
 */
const personaOf = (value: Option.Option<string>): Option.Option<Persona> => {
  if (Option.contains(value, "false")) {
    return Option.none();
  }
  if (Option.contains(value, "true")) {
    return Option.some("auditor");
  }
  if (Option.exists(value, (text) => extracted(text).fenced)) {
    return Option.some("pedantic");
  }
  return Option.some("regular");
};

/** Reads the checkout step of a view that may persist credentials, if it is one. */
export const checkoutOf = (view: StepView): readonly Checkout[] => {
  const { body } = view;
  if (!isRepositoryBody(body) || !isCheckout(body.uses) || body.with.type !== "literal") {
    return [];
  }
  const { uses } = body;
  const modern = isModern(uses);
  const value = Option.map(
    Option.fromNullishOr(body.with.value.get("persist-credentials")),
    displayEnv,
  );
  return pipe(
    personaOf(value),
    Option.map((level): Checkout => ({ step: view, uses, persona: level, modern })),
    Option.toArray,
  );
};

/**
 * Tells whether an upload step sends the workspace root, so persisted credentials end up in an
 * artifact.
 */
export const isVulnerableUpload = (view: StepView): boolean => {
  const { body } = view;
  if (!isRepositoryBody(body) || !isUpload(body.uses) || body.with.type !== "literal") {
    return false;
  }
  return Option.exists(
    Option.fromNullishOr(body.with.value.get("path")),
    (path) => path.type === "string" && pipe(splitPatterns(path.value), Arr.some(isDangerousPath)),
  );
};

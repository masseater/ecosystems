import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { RepositoryUses } from "#/presets/audit-workflows/common-model.ts";
import { displayEnv } from "#/presets/audit-workflows/common.ts";
import { asBare, extracted } from "#/presets/audit-workflows/expressions.ts";
import type { Persona } from "#/presets/audit-workflows/finding-model.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { COMMIT, usesMatches } from "#/presets/audit-workflows/uses.ts";
import { isAtLeast, parseVersion } from "#/presets/audit-workflows/version.ts";

/** @hime5 fu4.artipacked-steps.v6 First actions/checkout major version that no longer leaves credentials where an uploaded artifact can pick them up. */
const V6 = Option.getOrThrow(parseVersion("v6"));

const isCheckout = usesMatches("actions/checkout");

const isUpload = usesMatches("actions/upload-artifact");

export interface Checkout {
  readonly step: StepView;
  readonly uses: RepositoryUses;
  readonly persona: Persona;
  readonly modern: Option.Option<boolean>;
}

export const isModernTag = (tag: string): Option.Option<boolean> =>
  Option.map(parseVersion(tag), (version) => isAtLeast(V6)(version));

const isModern = (uses: RepositoryUses): Option.Option<boolean> => {
  if (COMMIT.test(uses.gitRef)) {
    return Option.none();
  }
  return isModernTag(uses.gitRef);
};

export const splitPatterns = (patterns: string): readonly string[] =>
  pipe(
    Str.split("\n")(patterns),
    Arr.map(Str.trim),
    Arr.filter((line) => Str.isNonEmpty(line) && !Str.startsWith("#")(line)),
  );

/** @hime5 fu4.artipacked-steps.dots Relative paths that upload the whole checkout, credentials included. */
const DOTS = new Set([".", "./", "..", "../"]);

const isDangerousPath = (path: string): boolean => {
  if (DOTS.has(path)) {
    return true;
  }
  const expr = extracted(path);
  return expr.fenced && Str.includes("github.workspace")(asBare(expr));
};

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

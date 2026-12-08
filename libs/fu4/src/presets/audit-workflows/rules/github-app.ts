import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { EnvValue } from "#/presets/audit-workflows/common-model.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type {
  Confidence,
  FindingDraft,
  SymbolicLocation,
} from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
  tip,
} from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { usesMatches } from "#/presets/audit-workflows/uses.ts";

import { revocation } from "./github-app-revocation.ts";

/**
 * Identifier and summary of the audit for risky GitHub App token requests.
 * @hime5 fu4.github-app.meta
 */
const meta = { ident: "github-app", desc: "dangerous use of GitHub App tokens" } as const;

/**
 * Token permission inputs that apply only to an organization, so a token asking for nothing else
 * may span the owner's installation.
 * @hime5 fu4.github-app.org-only-permissions
 */
const ORG_ONLY = new Set([
  "permission-custom-properties-for-organizations",
  "permission-enterprise-custom-properties-for-organizations",
  "permission-members",
  "permission-organization-administration",
  "permission-organization-announcement-banners",
  "permission-organization-copilot-seat-management",
  "permission-organization-custom-org-roles",
  "permission-organization-custom-properties",
  "permission-organization-custom-roles",
  "permission-organization-events",
  "permission-organization-hooks",
  "permission-organization-packages",
  "permission-organization-personal-access-token-requests",
  "permission-organization-personal-access-tokens",
  "permission-organization-plan",
  "permission-organization-projects",
  "permission-organization-secrets",
  "permission-organization-self-hosted-runners",
  "permission-organization-user-blocking",
]);

/** Recognizes a step that uses actions/create-github-app-token. */
const isCreateToken = usesMatches("actions/create-github-app-token");

/**
 * Starting finding shared by every GitHub App token problem, at high severity for regular users and
 * the given confidence.
 */
const base = (level: Confidence): FindingDraft =>
  pipe(finding(meta), confidence(level), severity(SEVERITY.high), persona(PERSONA.regular));

/**
 * A create-github-app-token step with its literal inputs, requested permissions and a way to point
 * at its `uses`.
 */
interface TokenStep {
  readonly view: StepView;
  readonly inputs: ReadonlyMap<string, EnvValue>;
  readonly requested: (annotation: string) => SymbolicLocation;
  readonly permissions: readonly string[];
}

/** Findings for a token step that turns off revoking the token when the job ends. */
const revokedFindings = ({ view, inputs, requested }: TokenStep): Drafts =>
  pipe(
    Option.fromNullishOr(inputs.get("skip-token-revoke")),
    Option.flatMap(revocation),
    Option.map(([level, annotation]) =>
      pipe(
        base(level),
        at(requested("app token requested here")),
        atPath(
          view.location,
          withKeys("with", "skip-token-revoke"),
          annotated(annotation),
          primary,
        ),
      ),
    ),
    Option.toArray,
  );

/**
 * Tells whether every requested permission is an organization-level one, which excuses an
 * owner-wide token.
 */
const isOrgOnly = (permissions: readonly string[]): boolean =>
  Arr.isReadonlyArrayNonEmpty(permissions) &&
  pipe(
    permissions,
    Arr.every((each) => ORG_ONLY.has(each)),
  );

/**
 * Findings for a token scoped to an owner without naming repositories, which grants access to every
 * repository of the installation.
 */
const ownerFindings = ({ view, inputs, requested, permissions }: TokenStep): Drafts => {
  if (!inputs.has("owner") || inputs.has("repositories") || isOrgOnly(permissions)) {
    return [];
  }
  return [
    pipe(
      base(SEVERITY.high),
      at(requested("app token requested here")),
      atPath(
        view.location,
        withKeys("with", "owner"),
        annotated("token granted access to all repositories for this owner's app installation"),
        primary,
      ),
      tip("use `repositories: 'repo1,repo2'` to scope the token to specific repositories"),
    ),
  ];
};

/**
 * Findings for a token requested without any permission input, which inherits all permissions of
 * the installation.
 */
const blanketFindings = ({ requested, permissions }: TokenStep): Drafts => {
  if (Arr.isReadonlyArrayNonEmpty(permissions)) {
    return [];
  }
  return [
    pipe(
      base(SEVERITY.high),
      at(requested("app token inherits blanket installation permissions")),
      tip("specify at least one `permission-<name>` input to limit the token's permissions"),
    ),
  ];
};

/** Names of the `permission-*` inputs a token step passes. */
const permissionInputs = (inputs: ReadonlyMap<string, EnvValue>): readonly string[] =>
  pipe(Arr.fromIterable(inputs.keys()), Arr.filter(Str.startsWith("permission-")));

/**
 * Reads a step as a GitHub App token request when it uses create-github-app-token with literal
 * inputs.
 */
const tokenStepOf = (view: StepView): Option.Option<TokenStep> => {
  const { body } = view;
  if (!isRepositoryBody(body) || !isCreateToken(body.uses) || body.with.type !== "literal") {
    return Option.none();
  }
  const usesAt = withinText(body.uses.raw)(withKeys("uses")(view.location));
  const inputs = body.with.value;
  return Option.some({
    view,
    inputs,
    requested: (annotation) => annotated(annotation)(usesAt),
    permissions: permissionInputs(inputs),
  });
};

/** Runs every GitHub App token check on one workflow or composite step. */
const step = (view: StepView): Drafts =>
  Option.match(tokenStepOf(view), {
    onNone: () => [],
    onSome: (token) => [
      ...revokedFindings(token),
      ...ownerFindings(token),
      ...blanketFindings(token),
    ],
  });

/**
 * Audit that flags GitHub App tokens left unrevoked, scoped to a whole owner, or holding blanket
 * permissions.
 * @hime5 fu4.github-app.audit
 */
export const githubApp: Audit = { ...meta, step, compositeStep: step };

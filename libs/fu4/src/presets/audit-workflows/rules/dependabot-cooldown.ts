import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import type { Cooldown, UpdateModel } from "#/presets/audit-workflows/dependabot-model.ts";
import {
  updateLocation,
  updateLocationWithGrip,
  updatesOf,
} from "#/presets/audit-workflows/dependabot.ts";
import type { UpdateView } from "#/presets/audit-workflows/dependabot.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft, SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";

/** @hime5 fu4.dependabot-cooldown.meta Identifier and summary of the audit for Dependabot updates that do not wait long enough before proposing new releases. */
const meta = {
  ident: "dependabot-cooldown",
  desc: "insufficient cooldown in Dependabot updates",
} as const;

/** @hime5 fu4.dependabot-cooldown.default-days Cooldown days Dependabot applies when an update sets none. */
const DEFAULT_DAYS = 3;

/** @hime5 fu4.dependabot-cooldown.semver-ecosystems Package ecosystems where Dependabot honors per-semver cooldown settings. */
const SEMVER_ECOSYSTEMS: ReadonlySet<string> = new Set([
  "apm",
  "bun",
  "bundler",
  "cargo",
  "composer",
  "conda",
  "deno",
  "dotnet-sdk",
  "elm",
  "gomod",
  "gradle",
  "julia",
  "maven",
  "mix",
  "npm",
  "nuget",
  "pip",
  "pub",
  "rust-toolchain",
  "sbt",
  "swift",
  "uv",
]);

type SemverKey = readonly [string, (cooldown: Cooldown) => Option.Option<number>];

/** @hime5 fu4.dependabot-cooldown.semver-keys Major, minor and patch cooldown settings, by their names in dependabot.yml. */
const SEMVER_KEYS: readonly SemverKey[] = [
  ["semver-major-days", ({ semverMajorDays }): Option.Option<number> => semverMajorDays],
  ["semver-minor-days", ({ semverMinorDays }): Option.Option<number> => semverMinorDays],
  ["semver-patch-days", ({ semverPatchDays }): Option.Option<number> => semverPatchDays],
];

interface Configured {
  readonly minimum: number;
  readonly update: UpdateView;
  readonly cooldown: Cooldown;
}

const implicit = (minimum: number): string =>
  `insufficient implicit default-days (less than ${String(minimum)})`;

const draftAt = (location: SymbolicLocation): FindingDraft =>
  pipe(finding(meta), at(location), confidence(SEVERITY.high), severity(SEVERITY.medium));

const semverDrafts = ({ minimum, update, cooldown }: Configured): readonly FindingDraft[] =>
  pipe(
    SEMVER_KEYS,
    Arr.filter(([, days]) => Option.exists(days(cooldown), (value) => value < minimum)),
    Arr.map(([key]) => pipe(updateLocation(update), withKeys("cooldown", key), primary, draftAt)),
  );

const allSemverSet = (cooldown: Cooldown): boolean =>
  pipe(
    SEMVER_KEYS,
    Arr.every(([, days]) => Option.isSome(days(cooldown))),
  );

const defaultLocation = ({ minimum, update, cooldown }: Configured): SymbolicLocation => {
  const base = updateLocation(update);
  return Option.match(cooldown.defaultDays, {
    onNone: () => pipe(base, withKeys("cooldown"), primary, annotated(implicit(minimum))),
    onSome: () =>
      pipe(
        base,
        withKeys("cooldown", "default-days"),
        primary,
        annotated(`insufficient default-days configured (less than ${String(minimum)})`),
      ),
  });
};

const defaultDraft = (configured: Configured): readonly FindingDraft[] => {
  if (Option.getOrElse(configured.cooldown.defaultDays, () => DEFAULT_DAYS) >= configured.minimum) {
    return [];
  }
  return [draftAt(defaultLocation(configured))];
};

const cooldownDrafts = (model: UpdateModel, configured: Configured): readonly FindingDraft[] => {
  if (!SEMVER_ECOSYSTEMS.has(model.packageEcosystem)) {
    return defaultDraft(configured);
  }
  const semver = semverDrafts(configured);
  if (allSemverSet(configured.cooldown)) {
    return semver;
  }
  return [...semver, ...defaultDraft(configured)];
};

const missingDrafts = (minimum: number, update: UpdateView): readonly FindingDraft[] => {
  if (minimum <= DEFAULT_DAYS) {
    return [];
  }
  return [pipe(updateLocationWithGrip(update), primary, annotated(implicit(minimum)), draftAt)];
};

const draftsOf =
  (minimum: number) =>
  (update: UpdateView): readonly FindingDraft[] =>
    pipe(
      Option.toArray(Arr.get(update.input.model.updates, update.index)),
      Arr.flatMap((model) =>
        Option.match(model.cooldown, {
          onNone: () => missingDrafts(minimum, update),
          onSome: (cooldown) => cooldownDrafts(model, { minimum, update, cooldown }),
        }),
      ),
    );

/** @hime5 fu4.dependabot-cooldown.audit Audit that flags Dependabot updates whose cooldown is shorter than required, so fresh malicious releases are not pulled in at once. */
export const dependabotCooldown: Audit = {
  ...meta,
  dependabot: (dependabot, context) =>
    pipe(updatesOf(dependabot), Arr.flatMap(draftsOf(context.config.cooldownDays))),
};

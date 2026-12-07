import type { RepoView } from "#/presets/audit-workflows/audit.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";

import { annotated, rootLocation, withKeys } from "./location.ts";

/** Points a finding at one repo entry in a pre-commit config. */
export const repoLocation = (repo: RepoView): SymbolicLocation =>
  annotated("this repo")(withKeys("repos", repo.index)(rootLocation("this pre-commit config")));

/** Points a finding at the repo key of a pre-commit repo entry. */
export const repoLocationWithGrip = (repo: RepoView): SymbolicLocation =>
  withKeys("repo")(repoLocation(repo));

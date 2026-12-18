import type { Problem } from "@r_masseater/repo-kit/problem";
import type { Project, SourceCheck } from "@r_masseater/repo-kit/project";
import { Array as Arr, Option, pipe } from "effect";

import { isTestFilePath } from "#/concept-report.ts";

import type { ProjectFacts } from "./facts.ts";
import { fileChecksOf } from "./file-checks.ts";
import { flowsIn } from "./flows.ts";
import { fileFactsIn } from "./free-literals.ts";
import type { SiteOutcome } from "./overlaps.ts";
import { ownerLookupOf } from "./owner-lookup.ts";
import { ownerDeclarationsIn } from "./owners.ts";
import type { OwnerScan } from "./owners.ts";
import { sitesIn } from "./sites.ts";
import type { ValueSite } from "./sites.ts";
import { checkOwnedLiterals, siteOutcome } from "./value-checks.ts";

/** @hime5 hime5.analysis.project-checks */
export interface ProjectChecks {
  readonly ownerScan: OwnerScan;
  readonly sourceChecks: readonly SourceCheck[];
}

const nodesOf = (sites: readonly ValueSite[]): readonly ValueSite["node"][] =>
  pipe(
    sites,
    Arr.map((site) => site.node),
  );

const productionFilesOf = (project: Project): Project["sourceFiles"] =>
  pipe(
    project.sourceFiles,
    Arr.filter((sourceFile) => !isTestFilePath(sourceFile.fileName)),
  );

const runChecks =
  (checks: ReturnType<typeof fileChecksOf>) =>
  (sourceFile: Project["sourceFiles"][number]): readonly Problem[] =>
    pipe(
      checks,
      Arr.flatMap((check) => check(sourceFile)),
    );

const leavesTrace = (outcome: SiteOutcome): boolean =>
  Option.isSome(outcome.comparison) ||
  Arr.isReadonlyArrayNonEmpty(outcome.fallback.problems) ||
  Arr.isReadonlyArrayNonEmpty(outcome.fallback.unowned);

export const projectFactsOf =
  ({ ownerScan, sourceChecks }: ProjectChecks) =>
  (project: Project): ProjectFacts => {
    const { checker } = project;
    const lookup = ownerLookupOf(project, ownerScan.owners);
    const ownerDeclarations = ownerDeclarationsIn(ownerScan.owners)(project);
    const sites = sitesIn(checker)(project);
    const flowContext = { checker, program: project.program, sites };
    const context = {
      ...lookup,
      vocabularies: project.library.vocabularies,
      flows: pipe(
        project.sourceFiles,
        Arr.flatMap((sourceFile) => flowsIn(flowContext)(sourceFile)),
      ),
    };
    const excluded = [...ownerDeclarations, ...nodesOf(sites)];
    const fileChecks = fileChecksOf(project, sourceChecks);
    return {
      ownerScan,
      problems: [
        ...pipe(
          productionFilesOf(project),
          Arr.flatMap((sourceFile) => checkOwnedLiterals(lookup)(sourceFile)),
        ),
        ...pipe(project.sourceFiles, Arr.flatMap(runChecks(fileChecks))),
      ],
      sites: pipe(sites, Arr.map(siteOutcome(context)), Arr.filter(leavesTrace)),
      literals: fileFactsIn(checker)(project.sourceFiles, excluded),
    };
  };

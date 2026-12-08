import { Array as Arr, pipe } from "effect";

export type Family = (typeof FAMILIES)[number];

export type CorpusName = (typeof CORPORA)[number];

/** @hime5 lint-bench.case.context */
export type Context = Readonly<{
  corpus: string;
  base: string;
  npm: string;
  bins: Readonly<Record<string, string>>;
  config: Readonly<Record<string, string>>;
}>;

/** @hime5 lint-bench.case.case */
export type Case = Readonly<{
  family: Family;
  tool: string;
  version: string;
  own: boolean;
  corpus: CorpusName;
  scope: string;
  repositoryRoot?: boolean;
  command: (context: Context) => string;
  files: (context: Context) => Readonly<Record<string, string>>;
  caches: (context: Context) => readonly string[];
  findings: (stdout: string) => readonly string[];
  keys?: string;
}>;

/** @hime5 lint-bench.case.timing */
export type Timing = Readonly<{ mean: number; stddev: number; runs: number }>;

/** @hime5 lint-bench.case.measurement */
export type Measurement = Readonly<{
  family: Family;
  tool: string;
  version: string;
  own: boolean;
  corpus: CorpusName;
  scope: string;
  cold: Timing;
  warm: Timing;
  peakRssMegabytes: number;
  findings: number;
  keys?: string;
  found: readonly string[];
}>;

/** @hime5 lint-bench.case.tool */
export type Tool = Omit<Case, "family" | "corpus" | "files" | "caches"> &
  Partial<Pick<Case, "files" | "caches">>;

/** @hime5 lint-bench.case.corpus-by-name */
export const CORPUS = { "masseater.dev": "masseater.dev", "nodejs/node": "nodejs/node" } as const;

/** @hime5 lint-bench.case.corpora */
const CORPORA = [CORPUS["masseater.dev"], CORPUS["nodejs/node"]] as const;

/** @hime5 lint-bench.case.family-by-name */
export const FAMILY = {
  markdown: "markdown",
  structure: "structure",
  workflows: "workflows",
  secrets: "secrets",
} as const;

/** @hime5 lint-bench.case.families */
export const FAMILIES = [
  FAMILY.markdown,
  FAMILY.structure,
  FAMILY.workflows,
  FAMILY.secrets,
] as const;

/** @hime5 lint-bench.case.no-files */
const NO_FILES: Readonly<Record<string, string>> = {};

/** @hime5 lint-bench.case.no-caches */
const NO_CACHES: readonly string[] = [];

export const caseOf =
  ({ family, corpus }: Readonly<{ family: Family; corpus: CorpusName }>) =>
  (tool: Tool): Case => ({
    files: () => NO_FILES,
    caches: () => NO_CACHES,
    ...tool,
    family,
    corpus,
  });

export const casesOf =
  (family: Family) =>
  (tools: readonly Tool[]): readonly Case[] =>
    pipe(
      CORPORA,
      Arr.flatMap((corpus) => pipe(tools, Arr.map(caseOf({ family, corpus })))),
    );

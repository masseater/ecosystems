import { Array as Arr, pipe } from "effect";

export type Family = (typeof FAMILIES)[number];

export type CorpusName = (typeof CORPORA)[number];

export type Context = Readonly<{
  corpus: string;
  base: string;
  npm: string;
  bins: Readonly<Record<string, string>>;
  config: Readonly<Record<string, string>>;
}>;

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

export type Timing = Readonly<{ mean: number; stddev: number; runs: number }>;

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

export type Tool = Omit<Case, "family" | "corpus" | "files" | "caches"> &
  Partial<Pick<Case, "files" | "caches">>;

/** @hime5 lint-bench.case.corpus-by-name Benchmark corpora keyed by themselves, so a case names the repository it reads rather than spelling it. */
export const CORPUS = { "masseater.dev": "masseater.dev", "nodejs/node": "nodejs/node" } as const;

/** @hime5 lint-bench.case.corpora Repositories every tool is benchmarked on, a small personal one and a large public one. */
const CORPORA = [CORPUS["masseater.dev"], CORPUS["nodejs/node"]] as const;

/** @hime5 lint-bench.case.family-by-name Benchmark families keyed by themselves, so a case set names its family rather than spelling it. */
export const FAMILY = {
  markdown: "markdown",
  structure: "structure",
  workflows: "workflows",
  secrets: "secrets",
} as const;

/** @hime5 lint-bench.case.families Linter families in the order their sections appear in the benchmark report. */
export const FAMILIES = [
  FAMILY.markdown,
  FAMILY.structure,
  FAMILY.workflows,
  FAMILY.secrets,
] as const;

/** @hime5 lint-bench.case.no-files Empty set of setup files for tools that need no configuration written before running. */
const NO_FILES: Readonly<Record<string, string>> = {};

/** @hime5 lint-bench.case.no-caches Empty list of cache paths for tools that keep no cache between runs. */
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

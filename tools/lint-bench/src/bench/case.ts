import { Array as Arr, pipe } from "effect";

/** Kind of linting a benchmarked tool does, used to compare tools that check the same things. */
export type Family = (typeof FAMILIES)[number];

/** Repository whose files a benchmark run lints. */
export type CorpusName = (typeof CORPORA)[number];

/**
 * Paths and settings a benchmark case needs at run time: the corpus checkout, installed binaries
 * and config files.
 */
export type Context = Readonly<{
  corpus: string;
  base: string;
  npm: string;
  bins: Readonly<Record<string, string>>;
  config: Readonly<Record<string, string>>;
}>;

/** One tool measured on one corpus, with the command to run and the files and caches it sets up. */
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

/** Mean, standard deviation and run count of a benchmark measured by hyperfine. */
export type Timing = Readonly<{ mean: number; stddev: number; runs: number }>;

/** Result of one benchmark case, joining the case's identity with its measured timings. */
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

/**
 * A benchmarked linter before it is paired with a family and corpus, with optional setup files and
 * caches.
 */
export type Tool = Omit<Case, "family" | "corpus" | "files" | "caches"> &
  Partial<Pick<Case, "files" | "caches">>;

/**
 * Benchmark corpora keyed by themselves, so a case names the repository it reads rather than spelling it.
 * @hime5 lint-bench.case.corpus-by-name
 */
export const CORPUS = { "masseater.dev": "masseater.dev", "nodejs/node": "nodejs/node" } as const;

/**
 * Repositories every tool is benchmarked on, a small personal one and a large public one.
 * @hime5 lint-bench.case.corpora
 */
const CORPORA = [CORPUS["masseater.dev"], CORPUS["nodejs/node"]] as const;

/**
 * Benchmark families keyed by themselves, so a case set names its family rather than spelling it.
 * @hime5 lint-bench.case.family-by-name
 */
export const FAMILY = {
  markdown: "markdown",
  structure: "structure",
  workflows: "workflows",
  secrets: "secrets",
} as const;

/**
 * Linter families in the order their sections appear in the benchmark report.
 * @hime5 lint-bench.case.families
 */
export const FAMILIES = [
  FAMILY.markdown,
  FAMILY.structure,
  FAMILY.workflows,
  FAMILY.secrets,
] as const;

/**
 * Empty set of setup files for tools that need no configuration written before running.
 * @hime5 lint-bench.case.no-files
 */
const NO_FILES: Readonly<Record<string, string>> = {};

/**
 * Empty list of cache paths for tools that keep no cache between runs.
 * @hime5 lint-bench.case.no-caches
 */
const NO_CACHES: readonly string[] = [];

/**
 * Pairs a tool with a family and corpus, filling in empty setup files and caches when the tool
 * gives none.
 */
export const caseOf =
  ({ family, corpus }: Readonly<{ family: Family; corpus: CorpusName }>) =>
  (tool: Tool): Case => ({
    files: () => NO_FILES,
    caches: () => NO_CACHES,
    ...tool,
    family,
    corpus,
  });

/** Expands tools of one family into a case for every benchmark corpus. */
export const casesOf =
  (family: Family) =>
  (tools: readonly Tool[]): readonly Case[] =>
    pipe(
      CORPORA,
      Arr.flatMap((corpus) => pipe(tools, Arr.map(caseOf({ family, corpus })))),
    );

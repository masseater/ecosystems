import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  appendTo,
  env,
  field,
  ghJson,
  isRecord,
  optionalEnv,
  stringField,
} from "#shared/runner.ts";

/** @hime5 ecosystems.verify-base.one */
const ONE = 1;

/** @hime5 ecosystems.verify-base.none */
const NONE = 0;

/** @hime5 ecosystems.verify-base.first-page */
const FIRST_PAGE = 1;

/** @hime5 ecosystems.verify-base.per-page */
export const PER_PAGE = 100;

/** @hime5 ecosystems.verify-base.max-pages */
const MAX_PAGES = 10;

/** @hime5 ecosystems.verify-base.whole-history */
const WHOLE_HISTORY = "";

/** @hime5 ecosystems.verify-base.depth-of-parent */
const DEPTH_OF_PARENT = "2";

/** @hime5 ecosystems.verify-base.no-commit */
const NO_COMMIT = "";

/** @hime5 ecosystems.verify-base.no-mark */
export const NO_MARK = "";

/** @hime5 ecosystems.verify-base.branches */
const BRANCHES = "refs/heads/";

/** @hime5 ecosystems.verify-base.commit */
export interface Commit {
  readonly sha: string;
  readonly parent: string;
}

/** @hime5 ecosystems.verify-base.event */
export interface Event {
  readonly name: string;
  readonly ref: string;
  readonly before: string;
  readonly target: string;
}

/** @hime5 ecosystems.verify-base.judged */
export type Judged = ReadonlySet<string> | undefined;

/** @hime5 ecosystems.verify-base.source */
export interface Source {
  readonly event: Event;
  readonly judged: Judged;
  readonly listed: (page: number) => readonly Commit[];
  readonly comparedWith: (revision: string) => unknown;
}

/** @hime5 ecosystems.verify-base.base */
export interface Base {
  readonly revision: string;
  readonly depth: string;
}

const judgedIn = (commits: readonly Commit[], judged: ReadonlySet<string>): readonly Base[] =>
  commits
    .map(({ sha }, index) => ({ revision: sha, depth: String(index + ONE) }))
    .filter(({ revision }, index) => index > NONE && judged.has(revision))
    .slice(NONE, ONE);

const nearestJudged = (
  source: Source,
  page = FIRST_PAGE,
  earlier: readonly Commit[] = [],
): readonly Base[] => {
  if (source.judged === undefined || source.judged.size === NONE) {
    return [];
  }
  const listed = source.listed(page);
  const commits = [...earlier, ...listed];
  const found = judgedIn(commits, source.judged);
  if (found.length > NONE || listed.length < PER_PAGE || page >= MAX_PAGES) {
    return found;
  }
  return nearestJudged(source, page + ONE, commits);
};

const partedFrom = ({ name, ref, before, target }: Event): readonly string[] => {
  if (ref !== `${BRANCHES}${target}`) {
    return [target];
  }
  if (name === "push" && before.replaceAll("0", "") !== NO_COMMIT) {
    return [before];
  }
  return [];
};

const unjudgedBase = ({ event, listed, comparedWith }: Source): Base => {
  const [other] = partedFrom(event);
  if (other === undefined) {
    const [head = { parent: NO_COMMIT }] = listed(FIRST_PAGE);
    return { revision: head.parent, depth: DEPTH_OF_PARENT };
  }
  const compared = comparedWith(other);
  return {
    revision: stringField(field(compared, "merge_base_commit"), "sha"),
    depth: String(Number(field(compared, "total_commits")) + ONE),
  };
};

export const chosenBase = (source: Source): Base => {
  const [base = unjudgedBase(source)] = nearestJudged(source);
  return base;
};

export const markName = (workflow: string, job: string): string =>
  `verify-judged-${encodeURIComponent(workflow).replaceAll("*", "%2A")}-${job}`;

/** @hime5 ecosystems.verify-base.run */
export interface Run {
  readonly event: Event;
  readonly judged: Judged;
  readonly head: string;
  readonly name: string;
}

export const markOf = ({ event, judged, head, name }: Run): string => {
  if (judged === undefined || judged.has(head) || !event.ref.startsWith(BRANCHES)) {
    return NO_MARK;
  }
  return name;
};

const parentOf = (commit: unknown): string => {
  const parents = field(commit, "parents");
  if (!Array.isArray(parents)) {
    throw new TypeError("parents is not an array");
  }
  const [first = NO_COMMIT] = parents.map((parent: unknown) => stringField(parent, "sha"));
  return first;
};

export const commitsOf = (listed: unknown): readonly Commit[] => {
  if (!Array.isArray(listed)) {
    throw new TypeError("the listed commits are not an array");
  }
  return listed.map((commit: unknown) => ({
    sha: stringField(commit, "sha"),
    parent: parentOf(commit),
  }));
};

const isOfBranch = (run: unknown, branch: string): boolean =>
  isRecord(run) &&
  run["head_branch"] === branch &&
  run["head_repository_id"] === run["repository_id"];

export const judgedCommits = (listed: unknown, branch: string): ReadonlySet<string> => {
  const artifacts = field(listed, "artifacts");
  if (!Array.isArray(artifacts)) {
    throw new TypeError("artifacts is not an array");
  }
  const runs = artifacts.map((artifact: unknown) => field(artifact, "workflow_run"));
  return new Set(
    runs.filter((run) => isOfBranch(run, branch)).map((run) => stringField(run, "head_sha")),
  );
};

const readable = (read: () => ReadonlySet<string>): Judged => {
  try {
    return read();
  } catch (error) {
    console.log(
      `::warning::This run cannot see which commits earlier runs checked to the end, so the commits of a cancelled run stay unchecked until a run can see it. In a private repository the job has to grant actions: read. ${String(error)}`,
    );
    return undefined;
  }
};

const fetchDepth = ({ depth }: Base, fullHistory: string): string => {
  if (fullHistory === "true") {
    return WHOLE_HISTORY;
  }
  return depth;
};

if (import.meta.main) {
  const token = env("GH_TOKEN");
  const repository = `repos/${env("GITHUB_REPOSITORY")}`;
  const head = env("GITHUB_SHA");
  const name = markName(env("GITHUB_WORKFLOW"), env("GITHUB_JOB"));
  const perPage = `per_page=${String(PER_PAGE)}`;
  const event: Event = {
    name: env("GITHUB_EVENT_NAME"),
    ref: env("GITHUB_REF"),
    before: optionalEnv("BEFORE_SHA") ?? NO_COMMIT,
    target: optionalEnv("GITHUB_BASE_REF") ?? env("DEFAULT_BRANCH"),
  };
  const read = (route: string): unknown => ghJson([`${repository}/${route}`], token);

  const judged = readable(() =>
    judgedCommits(
      read(`actions/artifacts?name=${encodeURIComponent(name)}&${perPage}`),
      env("GITHUB_REF_NAME"),
    ),
  );
  const base = chosenBase({
    event,
    judged,
    listed: (page) => commitsOf(read(`commits?sha=${head}&${perPage}&page=${String(page)}`)),
    comparedWith: (revision) => read(`compare/${encodeURIComponent(revision)}...${head}`),
  });
  const mark = markOf({ event, judged, head, name });

  const target = env("VERIFY_BASE");
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify({ mark, commit: head, base: base.revision }));
  console.log(`this run checks the commits after ${base.revision}`);
  appendTo("GITHUB_OUTPUT", {
    base: base.revision,
    depth: fetchDepth(base, env("FULL_HISTORY")),
  });
}

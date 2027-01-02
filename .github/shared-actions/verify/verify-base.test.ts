import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { array, boolean, constantFrom, integer, record } from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import {
  NO_MARK,
  PER_PAGE,
  chosenBase,
  commitsOf,
  judgedCommits,
  markName,
  markOf,
} from "./verify-base.ts";
import type { Base, Commit, Event, Judged, Source } from "./verify-base.ts";

/** @hime5 ecosystems.test.verify-base.start */
const START = 0;

/** @hime5 ecosystems.test.verify-base.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 ecosystems.test.verify-base.lowest */
const LOWEST = 0;

/** @hime5 ecosystems.test.verify-base.step */
const STEP = 1;

/** @hime5 ecosystems.test.verify-base.commits-ahead */
const COMMITS_AHEAD = 1;

/** @hime5 ecosystems.test.verify-base.from-end */
const FROM_END = 1;

/** @hime5 ecosystems.test.verify-base.mainline-parents */
const MAINLINE_PARENTS = 1;

/** @hime5 ecosystems.test.verify-base.parent-offset */
const PARENT_OFFSET = 1;

/** @hime5 ecosystems.test.verify-base.min-drops */
const MIN_DROPS = 1;

/** @hime5 ecosystems.test.verify-base.min-length */
const MIN_LENGTH = 1;

/** @hime5 ecosystems.test.verify-base.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 ecosystems.test.verify-base.histories */
const HISTORIES = 300;

/** @hime5 ecosystems.test.verify-base.max-acts */
const MAX_ACTS = 12;

/** @hime5 ecosystems.test.verify-base.max-drops */
const MAX_DROPS = 3;

/** @hime5 ecosystems.test.verify-base.sha-length */
const SHA_LENGTH = 40;

/** @hime5 ecosystems.test.verify-base.own-repository */
const OWN_REPOSITORY = 7;

/** @hime5 ecosystems.test.verify-base.fork */
const FORK = 8;

/** @hime5 ecosystems.test.verify-base.main */
const MAIN = "refs/heads/main";

/** @hime5 ecosystems.test.verify-base.name */
const NAME = "verify-judged-verify-shard";

/** @hime5 ecosystems.test.verify-base.push */
const PUSH: Event = { name: "push", ref: MAIN, before: "c2", target: "main" };

/** @hime5 ecosystems.test.verify-base.daily */
const DAILY: Event = { name: "schedule", ref: MAIN, before: "", target: "main" };

const line = (...shas: readonly string[]): readonly Commit[] =>
  shas.map((sha, index) => ({ sha, parent: shas[index + STEP] ?? "" }));

const compared = (sha: string, commits: number): unknown => ({
  merge_base_commit: { sha },
  total_commits: commits,
});

const baseFor = (given: Partial<Source>): Base =>
  chosenBase({
    event: PUSH,
    judged: new Set(),
    listed: () => line("c3", "c2", "c1", "c0"),
    comparedWith: () => compared("c2", COMMITS_AHEAD),
    ...given,
  });

const comparing = (event: Event): string => {
  const asked: string[] = [];
  baseFor({
    event,
    comparedWith: (revision) => {
      asked.push(revision);
      return compared("c2", COMMITS_AHEAD);
    },
  });
  return asked.join(", ");
};

const marked = (judged: Judged, ref: string): string =>
  markOf({ event: { ...PUSH, ref }, judged, head: "c3", name: NAME });

describe("the commit after which a run checks, when an earlier commit is judged,", () => {
  test("is the nearest judged one, so the next run checks the commits of a cancelled run", () => {
    const base = baseFor({ judged: new Set(["c0", "c1"]) });

    expect(base).toStrictEqual({ revision: "c1", depth: "3" });
  });

  test("is never the run's own, so a run started again or once a day checks its push again", () => {
    const base = baseFor({ event: DAILY, judged: new Set(["c3", "c1"]) });

    expect(base).toStrictEqual({ revision: "c1", depth: "3" });
  });

  test("is found on a later page of the history", () => {
    const shas = Array.from({ length: PER_PAGE + STEP + STEP }, (_commit, index) => `h${index}`);
    const history = line(...shas);
    const last = shas.slice(-FROM_END);
    const base = baseFor({
      judged: new Set(last),
      listed: (page) => history.slice((page - STEP) * PER_PAGE, page * PER_PAGE),
    });

    expect(base).toStrictEqual({ revision: last.join(""), depth: String(shas.length) });
  });
});

describe("the commit after which a run checks, when no commit is judged,", () => {
  test("is where the old and the new branch part", () => {
    const base = baseFor({ comparedWith: () => compared("c1", COMMITS_AHEAD + COMMITS_AHEAD) });

    expect(base).toStrictEqual({ revision: "c1", depth: "3" });
  });

  test("is the parent when nothing was pushed", () => {
    expect(baseFor({ event: DAILY })).toStrictEqual({ revision: "c2", depth: "2" });
  });

  test("is the parent when the push created the default branch", () => {
    const created = { ...PUSH, before: "0".repeat(SHA_LENGTH) };

    expect(baseFor({ event: created })).toStrictEqual({ revision: "c2", depth: "2" });
  });

  test("is where another branch or a pull request left its target", () => {
    const topic = { ...PUSH, ref: "refs/heads/topic" };
    const pull = { ...PUSH, name: "pull_request", ref: "refs/pull/1/merge", target: "next" };
    const asked = [PUSH, topic, pull].map((event) => comparing(event));

    expect(asked).toStrictEqual(["c2", "main", "next"]);
  });
});

describe("the mark of a judged commit", () => {
  test("is left once for each commit of a branch", () => {
    expect(marked(new Set(["c2"]), MAIN)).toBe(NAME);
    expect(marked(new Set(["c3"]), MAIN)).toBe(NO_MARK);
  });

  test("is not left for the merge commit of a pull request, which no branch holds", () => {
    expect(marked(new Set(), "refs/pull/1/merge")).toBe(NO_MARK);
  });

  test("has a name of its own for each job of each workflow that an artifact can carry", () => {
    expect(markName("verify", "shard")).toBe(NAME);
    expect(markName('a/b: "*"', "verify")).toBe("verify-judged-a%2Fb%3A%20%22%2A%22-verify");
  });

  test("counts for runs on the same branch of the same repository", () => {
    const artifacts = [
      { sha: "own", branch: "main", repository: OWN_REPOSITORY },
      { sha: "other", branch: "topic", repository: OWN_REPOSITORY },
      { sha: "fork", branch: "main", repository: FORK },
    ].map(({ sha, branch, repository }) => ({
      workflow_run: {
        head_sha: sha,
        head_branch: branch,
        head_repository_id: repository,
        repository_id: OWN_REPOSITORY,
      },
    }));
    const judged = judgedCommits({ artifacts: [...artifacts, {}] }, "main");

    expect([...judged]).toStrictEqual(["own"]);
  });
});

test("reads the first parent of each listed commit", () => {
  const listed = [
    { sha: "merge", parents: [{ sha: "main" }, { sha: "topic" }] },
    { sha: "root", parents: [] },
  ];

  expect(commitsOf(listed)).toStrictEqual([
    { sha: "merge", parent: "main" },
    { sha: "root", parent: "" },
  ]);
});

/** @hime5 ecosystems.test.verify-base.act */
interface Act {
  readonly kind: string;
  readonly drops: number;
  readonly again: number;
  readonly ends: boolean;
}

/** @hime5 ecosystems.test.verify-base.graph */
type Graph = ReadonlyMap<string, readonly string[]>;

/** @hime5 ecosystems.test.verify-base.started */
interface Started {
  readonly event: Event;
  readonly head: string;
}

/** @hime5 ecosystems.test.verify-base.world */
interface World {
  readonly graph: Graph;
  readonly tip: string;
  readonly started: readonly Started[];
  readonly marks: ReadonlySet<string>;
  readonly checked: ReadonlySet<string>;
}

/** @hime5 ecosystems.test.verify-base.chosen */
interface Chosen {
  readonly run: Started;
  readonly judged: Judged;
  readonly base: Base;
  readonly range: readonly string[];
}

/** @hime5 ecosystems.test.verify-base.seen */
interface Seen {
  readonly checksItself: boolean;
  readonly fetched: boolean;
  readonly unchecked: readonly string[];
}

/** @hime5 ecosystems.test.verify-base.root */
const ROOT = "c0";

/** @hime5 ecosystems.test.verify-base.oldest-commit */
const OLDEST_COMMIT = "c1";

/** @hime5 ecosystems.test.verify-base.first-world */
const FIRST_WORLD: World = {
  graph: new Map([
    [ROOT, []],
    [OLDEST_COMMIT, [ROOT]],
  ]),
  tip: OLDEST_COMMIT,
  started: [],
  marks: new Set([ROOT]),
  checked: new Set([ROOT]),
};

const parentsIn = (graph: Graph, sha: string): readonly string[] => graph.get(sha) ?? [];

const lineage = (graph: Graph, sha: string): readonly string[] => {
  const seen = new Set([sha]);
  for (const reached of seen) {
    for (const parent of parentsIn(graph, reached)) {
      seen.add(parent);
    }
  }
  return [...graph.keys()].filter((known) => seen.has(known)).toReversed();
};

const mainline = (graph: Graph, tip: string): readonly string[] => {
  const shas = new Set([tip]);
  for (const sha of shas) {
    for (const parent of parentsIn(graph, sha).slice(START, MAINLINE_PARENTS)) {
      shas.add(parent);
    }
  }
  return [...shas];
};

const grown = (graph: Graph, { kind, drops }: Act, tip: string): Graph => {
  const first = `c${graph.size}`;
  const second = `c${graph.size + STEP}`;
  const older = mainline(graph, tip);
  if (kind === "merge") {
    return new Map([...graph, [first, [older[PARENT_OFFSET] ?? tip]], [second, [tip, first]]]);
  }
  if (kind === "force-push") {
    return new Map([...graph, [first, [older[drops] ?? ROOT]], [second, [first]]]);
  }
  return new Map([...graph, [first, [tip]], [second, [first]]]);
};

const startedIn = (world: World, act: Act): World => {
  const daily = { event: DAILY, head: world.tip };
  if (act.kind === "daily") {
    return { ...world, started: [...world.started, daily] };
  }
  if (act.kind === "again") {
    return { ...world, started: [...world.started, world.started[act.again] ?? daily] };
  }
  const graph = grown(world.graph, act, world.tip);
  const [tip = ROOT] = [...graph.keys()].toReversed();
  const push = { event: { ...PUSH, before: world.tip }, head: tip };
  return { ...world, graph, tip, started: [...world.started, push] };
};

const comparedIn = (graph: Graph, before: string, head: string): unknown => {
  const old = lineage(graph, before);
  const now = lineage(graph, head);
  const parting = now.find((sha) => old.includes(sha)) ?? ROOT;
  return compared(parting, now.filter((sha) => !old.includes(sha)).length);
};

const chosenIn = ({ graph, started, tip, marks: judged }: World): Chosen => {
  const [run = { event: DAILY, head: tip }] = started.toReversed();
  const listed = lineage(graph, run.head).map((sha) => ({
    sha,
    parent: mainline(graph, sha)[PARENT_OFFSET] ?? "",
  }));
  const base = chosenBase({
    event: run.event,
    judged,
    listed: () => listed,
    comparedWith: (before) => comparedIn(graph, before, run.head),
  });
  const old = lineage(graph, base.revision);
  const range = lineage(graph, run.head).filter((sha) => !old.includes(sha));
  return { run, judged, base, range };
};

const endedIn = (world: World, { ends }: Act, chosen: Chosen): World => {
  if (!ends) {
    return world;
  }
  const { event, head } = chosen.run;
  const mark = markOf({ event, judged: chosen.judged, head, name: NAME });
  const left = [head].filter(() => mark === NAME);
  return {
    ...world,
    marks: new Set([...world.marks, ...left]),
    checked: new Set([...world.checked, ...chosen.range]),
  };
};

const uncheckedIn = ({ graph, checked }: World, { ends }: Act, head: string): readonly string[] => {
  if (!ends) {
    return [];
  }
  return lineage(graph, head).filter((sha) => !checked.has(sha));
};

const fetchedBy = (graph: Graph, head: string, depth: number): readonly string[] => {
  const levels = [[head]];
  for (const level of levels) {
    const parents = level.flatMap((sha) => parentsIn(graph, sha));
    if (levels.length < depth && parents.length > EMPTY_LENGTH) {
      levels.push(parents);
    }
  }
  return levels.flat();
};

const ranBy = (world: World, acts: readonly Act[]): readonly Seen[] => {
  const [act, ...rest] = acts;
  if (act === undefined) {
    return [];
  }
  const begun = startedIn(world, act);
  const chosen = chosenIn(begun);
  const { run, base, range } = chosen;
  const ended = endedIn(begun, act, chosen);
  const fetched = fetchedBy(ended.graph, run.head, Number(base.depth));
  const seen = {
    checksItself: range.includes(run.head),
    fetched: fetched.includes(base.revision),
    unchecked: uncheckedIn(ended, act, run.head),
  };
  return [seen, ...ranBy(ended, rest)];
};

/** @hime5 ecosystems.test.verify-base.act-arb */
const actArb = record({
  kind: constantFrom("push", "push", "merge", "force-push", "daily", "again"),
  drops: integer({ min: MIN_DROPS, max: MAX_DROPS }),
  again: integer({ min: LOWEST, max: MAX_ACTS }),
  ends: boolean(),
});

oracleProperty({
  id: "verify-base.no-commit-stays-unchecked",
  owns: [
    ".github/shared-actions/verify/verify-base.ts#chosenBase",
    ".github/shared-actions/verify/verify-base.ts#markOf",
  ],
  law: {
    statement:
      "Whatever runs were cancelled, broke, were started again or followed a force push, a run that checks its commits to the end leaves no commit of its branch unchecked, always checks its own commit, and fetches enough history to reach its base.",
    authority: ".github/shared-actions/verify/action.yml",
    limits:
      "Holds from the first judged commit on, for as long as the marks are kept, and for runs that choose their base one after another.",
  },
  histories: {
    arbitrary: array(actArb, { minLength: MIN_LENGTH, maxLength: MAX_ACTS }),
    runs: HISTORIES,
    fixedSeeds: [FIXED_SEED],
  },
  model: (acts) => acts.map(() => ({ checksItself: true, fetched: true, unchecked: [] })),
  driver: (acts, observe) => {
    const runs = ranBy(FIRST_WORLD, acts);
    observe("runs", runs);
  },
  check: (_acts, observations, expected) => {
    const [runs = { value: "no observation" }] = observations;
    return differs("runs", "every commit is checked", runs.value, expected) ?? pass;
  },
});

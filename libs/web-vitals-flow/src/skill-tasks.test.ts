import { layerTest } from "@effect/platform-node/NodeHttpServer";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import type { PlatformError } from "effect";
import {
  Array,
  Context,
  Effect,
  FileSystem,
  Layer,
  ManagedRuntime,
  Option,
  Path,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { afterAll, describe, expect, test } from "vite-plus/test";

import { NEXT_PAGE, SHIFTING_PAGE, STABLE_PAGE } from "./skill-tasks.test.fixture.ts";

/** @hime5 web-vitals-flow.skill-tasks.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 web-vitals-flow.skill-tasks.http-not-found */
const HTTP_NOT_FOUND = 404;

/** @hime5 web-vitals-flow.skill-tasks.first-run */
const FIRST_RUN = 1;

/** @hime5 web-vitals-flow.skill-tasks.passed */
const PASSED = 0;

/** @hime5 web-vitals-flow.skill-tasks.runs */
const RUNS = 3;

/** @hime5 web-vitals-flow.skill-tasks.pages */
const PAGES: Readonly<Record<string, string>> = {
  "/stable/": STABLE_PAGE,
  "/stable/next": NEXT_PAGE,
  "/shifting/": SHIFTING_PAGE,
};

/** @hime5 web-vitals-flow.skill-tasks.gate-arguments */
type GateArguments = (url: string, reportDirectory: string) => readonly string[];

/** @hime5 web-vitals-flow.skill-tasks.gate-in-container */
const gateInContainer: GateArguments = (url, reportDirectory) => [
  "--runs",
  RUNS.toString(),
  "--report-dir",
  reportDirectory,
  "--chrome-flags=--no-sandbox --disable-dev-shm-usage",
  url,
];

/** @hime5 web-vitals-flow.skill-tasks.gate-with-split-chrome-flags */
const gateWithSplitChromeFlags: GateArguments = (url, reportDirectory) => [
  "--runs",
  RUNS.toString(),
  "--report-dir",
  reportDirectory,
  "--chrome-flags",
  "--no-sandbox",
  url,
];

/** @hime5 web-vitals-flow.skill-tasks.gate-with-one-run */
const gateWithOneRun: GateArguments = (url, reportDirectory) => [
  "--runs",
  "1",
  "--report-dir",
  reportDirectory,
  "--chrome-flags=--no-sandbox",
  url,
];

/** @hime5 web-vitals-flow.skill-tasks.page */
const page = HttpServerRequest.HttpServerRequest.pipe(
  Effect.map((request) =>
    Option.match(Option.fromNullishOr(PAGES[request.url]), {
      onSome: (html) => HttpServerResponse.html(html),
      onNone: () => HttpServerResponse.empty({ status: HTTP_NOT_FOUND }),
    }),
  ),
);

/** @hime5 web-vitals-flow.skill-tasks.serve-site */
const serveSite = Layer.build(layerTest).pipe(
  Effect.orDie,
  Effect.map(Context.get(HttpServer.HttpServer)),
  Effect.tap((server) => server.serve(page)),
  Effect.map((server) => HttpServer.formatAddress(server.address)),
);

/** @hime5 web-vitals-flow.skill-tasks.outcome */
interface Outcome {
  readonly exitCode: ChildProcessSpawner.ExitCode;
  readonly output: string;
  readonly errors: string;
  readonly reports: readonly string[];
}

const gate = (
  gateArguments: GateArguments,
  url: string,
): Effect.Effect<
  Outcome,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* spawn() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const reportDirectory = yield* fileSystem.makeTempDirectoryScoped();
    const handle = yield* spawner.spawn(
      ChildProcess.make(
        process.execPath,
        [
          path.join(import.meta.dirname, "..", "bin", "web-vitals-flow.ts"),
          ...gateArguments(url, reportDirectory),
        ],
        { extendEnv: true },
      ),
    );
    const { output, errors, exitCode } = yield* Effect.all(
      {
        output: handle.stdout.pipe(Stream.decodeText, Stream.mkString),
        errors: handle.stderr.pipe(Stream.decodeText, Stream.mkString),
        exitCode: handle.exitCode,
      },
      { concurrency: "unbounded" },
    );
    const reports = yield* fileSystem.readDirectory(reportDirectory);
    return { exitCode, output, errors, reports };
  }).pipe(Effect.scoped);

/** @hime5 web-vitals-flow.skill-tasks.expected-reports */
const expectedReports = pipe(
  Array.range(FIRST_RUN, RUNS),
  Array.flatMap((run) => [`flow-${run.toString()}.html`, `flow-${run.toString()}.json`]),
);

const allReportsWritten = (outcome: Outcome): boolean =>
  pipe(
    expectedReports,
    Array.every((report) => Array.contains(outcome.reports, report)),
  );

const problemsOfStable = (origin: string, outcome: Outcome): readonly string[] =>
  Array.getSomes([
    Option.liftPredicate("a stable site must pass", () => outcome.exitCode !== PASSED),
    Option.liftPredicate(
      "the load and the link click must both be measured",
      () =>
        !Str.includes(`load ${origin}/stable/`)(outcome.output) ||
        !Str.includes(`${origin}/stable/ -> ${origin}/stable/next`)(outcome.output),
    ),
    Option.liftPredicate(
      "every run must leave an HTML and a JSON report",
      () => !allReportsWritten(outcome),
    ),
  ]);

const problemsOfShifting = (origin: string, outcome: Outcome): readonly string[] =>
  Array.getSomes([
    Option.liftPredicate("a shifting site must fail", () => outcome.exitCode === PASSED),
    Option.liftPredicate(
      "the failure must name the shifting load and CLS",
      () =>
        !Str.includes("web-vitals-flow/cls")(outcome.output) ||
        !Str.includes(`╭─[load ${origin}/shifting/]`)(outcome.output),
    ),
    Option.liftPredicate(
      "the reports of a failing run must still be written",
      () => !allReportsWritten(outcome),
    ),
  ]);

const grade = (
  gateArguments: GateArguments,
): Effect.Effect<
  readonly string[],
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* graded() {
    const origin = yield* serveSite;
    const stable = yield* gate(gateArguments, `${origin}/stable/`);
    const shifting = yield* gate(gateArguments, `${origin}/shifting/`);
    return [...problemsOfStable(origin, stable), ...problemsOfShifting(origin, shifting)];
  }).pipe(Effect.scoped);

/** @hime5 web-vitals-flow.skill-tasks.measured-nothing */
const MEASURED_NOTHING = [
  "a stable site must pass",
  "every run must leave an HTML and a JSON report",
  "the failure must name the shifting load and CLS",
];

describe("skill task: measure-web-vitals", () => {
  test("a CI gate in a container passes a stable site and fails a shifting one with its reports", () =>
    Effect.gen(function* correct() {
      const problems = yield* grade(gateInContainer);

      expect(problems).toStrictEqual([]);
    }).pipe(services.runPromise));

  test("the grader rejects --chrome-flags with its value split off", () =>
    Effect.gen(function* split() {
      const problems = yield* grade(gateWithSplitChromeFlags);

      expect(problems).toStrictEqual(expect.arrayContaining(MEASURED_NOTHING));
    }).pipe(services.runPromise));

  test("the grader rejects fewer than three runs", () =>
    Effect.gen(function* oneRun() {
      const problems = yield* grade(gateWithOneRun);

      expect(problems).toStrictEqual(expect.arrayContaining(MEASURED_NOTHING));
    }).pipe(services.runPromise));
});

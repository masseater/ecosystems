import { runMain } from "@r_masseater/node-repo/node-main";
import { Array, Console, Effect, FileSystem, Path, Schema, String, pipe } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { measureFlow } from "#/measure-flow/index.ts";
import { summarize } from "#/web-vitals/index.ts";

/**
 * At least one page must be given to measure.
 * @hime5 web-vitals-flow.web-vitals-flow-command.minimum-urls
 */
const MINIMUM_URLS = 1;

/**
 * Number of the first run, used in report file names.
 * @hime5 web-vitals-flow.web-vitals-flow-command.first-run
 */
const FIRST_RUN = 1;

/**
 * Runs made when --runs is not given, enough for a stable median.
 * @hime5 web-vitals-flow.web-vitals-flow-command.default-runs
 */
const DEFAULT_RUNS = 5;

/**
 * Fewest runs whose median is meaningful for judging each step.
 * @hime5 web-vitals-flow.web-vitals-flow-command.minimum-runs
 */
const MINIMUM_RUNS = 3;

/** Alias of the Schema tagged error constructor used to declare the failure of poor vitals. */
const taggedError = Schema.TaggedError;

class PoorVitals extends taggedError<PoorVitals, { readonly brand: unique symbol }>()(
  "PoorVitals",
  { message: Schema.String },
) {}

/** Integer check that rejects --runs below the count a median needs. */
const AtLeastMinimumRuns = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(MINIMUM_RUNS, {
    message: `--runs is too few; the median needs at least ${MINIMUM_RUNS.toString()} runs`,
  }),
);

/** Serializes a flow result to JSON for the per-run report. */
const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * CLI that runs the page flow several times, writes HTML and JSON reports and fails when a median
 * vital is poor.
 * @hime5 web-vitals-flow.web-vitals-flow-command.command
 */
const command = Command.make(
  "web-vitals-flow",
  {
    urls: Argument.String("url").pipe(
      Argument.atLeast(MINIMUM_URLS),
      Argument.withDescription("Pages to load; each same-origin link on them is also clicked"),
    ),
    chromeFlags: Flag.String("chrome-flags").pipe(
      Flag.withDefault(""),
      Flag.withDescription("Space-separated flags passed to Chrome"),
    ),
    runs: Flag.Int("runs").pipe(
      Flag.withSchema(AtLeastMinimumRuns),
      Flag.withDefault(DEFAULT_RUNS),
      Flag.withDescription("How many times the flow runs; each step is judged by its median"),
    ),
    reportDirectory: Flag.String("report-dir").pipe(
      Flag.withDefault("report"),
      Flag.withDescription("Where flow-<run>.html and flow-<run>.json are written"),
    ),
  },
  ({ urls, chromeFlags, runs, reportDirectory }) =>
    Effect.gen(function* measure() {
      const flags = pipe(chromeFlags, String.split(" "), Array.filter(Boolean));
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* fileSystem.makeDirectory(reportDirectory, { recursive: true });
      const results = yield* Effect.forEach(
        Array.range(FIRST_RUN, runs),
        (run) =>
          Effect.gen(function* measureRun() {
            const { result, html, unclickable } = yield* measureFlow(urls, flags);
            yield* fileSystem.writeFileString(
              path.join(reportDirectory, `flow-${run.toString()}.html`),
              html,
            );
            const json = yield* encodeJson(result);
            yield* fileSystem.writeFileString(
              path.join(reportDirectory, `flow-${run.toString()}.json`),
              json,
            );
            return { result, unclickable };
          }),
        { concurrency: 1 },
      );
      const { table, failures } = summarize(results);
      yield* Console.log(table);
      return yield* Array.match(failures, {
        onEmpty: () => Effect.void,
        onNonEmpty: (poor) =>
          Effect.fail(PoorVitals.make({ message: `poor web vitals: ${Array.join(poor, ", ")}` })),
      }).pipe(Effect.withSpan("web-vitals.judge", { attributes: { failures } }));
    }),
);

/** Entry point of the web-vitals-flow binary, running the CLI with Node services. */
export const runWebVitalsFlow = (): void => {
  command.pipe(Command.run({ version: "0.0.0" }), runMain("web-vitals-flow"));
};

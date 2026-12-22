import { runMain, setExitCode } from "@r_masseater/node-repo/node-main";
import { summaryOf } from "@r_masseater/vpa";
import type { mergeOutcomes } from "@r_masseater/vpa";
import { renderFindings } from "@r_masseater/vpa/run";
import { Array, Console, Effect, FileSystem, Path, Schema, String, pipe } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { measureFlow } from "#/measure-flow/index.ts";
import { summarize } from "#/web-vitals/index.ts";

type Finding = ReturnType<typeof mergeOutcomes>["findings"][number];

/** @hime5 web-vitals-flow.web-vitals-flow-command.minimum-urls */
const MINIMUM_URLS = 1;

/** @hime5 web-vitals-flow.web-vitals-flow-command.first-run */
const FIRST_RUN = 1;

/** @hime5 web-vitals-flow.web-vitals-flow-command.default-runs */
const DEFAULT_RUNS = 5;

/** @hime5 web-vitals-flow.web-vitals-flow-command.minimum-runs */
const MINIMUM_RUNS = 3;

const taggedError = Schema.TaggedError;

class PoorVitals extends taggedError<PoorVitals, { readonly brand: unique symbol }>()(
  "PoorVitals",
  { message: Schema.String },
) {}

/** @hime5 web-vitals-flow.web-vitals-flow-command.at-least-minimum-runs */
const AtLeastMinimumRuns = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(MINIMUM_RUNS, {
    message: `--runs is too few; the median needs at least ${MINIMUM_RUNS.toString()} runs`,
  }),
);

const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const judge = (findings: readonly Finding[]): Effect.Effect<void, PoorVitals> => {
  const failures = pipe(
    findings,
    Array.map(({ file, rule }) => `${file}: ${rule}`),
  );
  return Array.match(findings, {
    onEmpty: () => Effect.void,
    onNonEmpty: () =>
      Effect.fail(PoorVitals.make({ message: `poor web vitals: ${Array.join(failures, ", ")}` })),
  }).pipe(Effect.withSpan("web-vitals.judge", { attributes: { failures } }));
};

const report = (
  findings: readonly Finding[],
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* print() {
    const path = yield* Path.Path;
    const rendered = yield* renderFindings(path.resolve("."), findings);
    yield* Console.log(
      pipe(
        [rendered, summaryOf("web-vitals-flow", { findings })],
        Array.filter(String.isNonEmpty),
        Array.join("\n\n"),
      ),
    );
    yield* setExitCode(Array.isReadonlyArrayNonEmpty(findings));
  });

/** @hime5 web-vitals-flow.web-vitals-flow-command.command */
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
      const { table, findings } = summarize(results);
      yield* Console.log(table);
      yield* judge(findings).pipe(Effect.ignore);
      yield* report(findings);
    }),
);

export const runWebVitalsFlow = (): void => {
  command.pipe(Command.run({ version: "0.0.0" }), runMain("web-vitals-flow"));
};

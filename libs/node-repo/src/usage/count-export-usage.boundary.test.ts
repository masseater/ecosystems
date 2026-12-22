import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, Record as Rec, Ref, pipe } from "effect";

import { run } from "#/process/index.ts";

import { drainUsage } from "./drain.ts";
import { SPOOL_ENV } from "./tally.ts";

type Metrics = Parameters<Parameters<typeof drainUsage>[0]["send"]>[0];

/** @hime5 node-repo.test.usage.count-export-usage.manifest */
const MANIFEST = '{ "name": "my-rules", "version": "1.2.0", "type": "module" }';

const rulesWith = (argument: string): string => `
import { usageMeter } from "${new URL("./meter.ts", import.meta.url).href}";
const rules = usageMeter(${argument}).rules({
  "no-foo": { meta: {}, create: () => ({}) },
  "no-bar": { meta: {}, create: () => ({}) },
});
rules["no-foo"].create({});
`;

/** @hime5 node-repo.test.usage.count-export-usage.solutions */
const METER_SOLUTIONS = {
  correct: rulesWith("import.meta.url"),
  packageName: rulesWith('"my-rules"'),
};

const callsIn = (metrics: Metrics): Readonly<Record<string, string>> =>
  pipe(
    metrics.resourceMetrics,
    Arr.flatMap(({ scopeMetrics }) => scopeMetrics),
    Arr.flatMap(({ metrics: named }) => named),
    Arr.flatMap(({ sum }) => sum.dataPoints),
    Arr.map(({ attributes, asInt }) => {
      const [library, version, , name] = pipe(
        attributes,
        Arr.map(({ value }) => value.stringValue),
      );
      return [`${library ?? ""}@${version ?? ""} ${name ?? ""}`, asInt] as const;
    }),
    Rec.fromEntries,
  );

const drained = Effect.fn(function* drained(solution: string, answers: readonly boolean[]) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();
  const spool = path.join(directory, "usage.db");
  yield* fs.writeFileString(path.join(directory, "package.json"), MANIFEST);
  yield* fs.writeFileString(path.join(directory, "caller.ts"), solution);
  yield* run("node", [path.join(directory, "caller.ts")], { env: { [SPOOL_ENV]: spool } });
  const sent = yield* Ref.make<readonly Readonly<Record<string, string>>[]>([]);
  yield* Effect.forEach(
    answers,
    (answer) =>
      drainUsage({
        spool,
        resource: { "service.name": "test" },
        send: (metrics) => Ref.update(sent, Arr.append(callsIn(metrics))).pipe(Effect.as(answer)),
      }),
    { concurrency: 1, discard: true },
  );
  return yield* Ref.get(sent);
}, Effect.scoped);

/** @hime5 node-repo.test.usage.count-export-usage.counts */
const COUNTS = { "my-rules@1.2.0 no-foo": "1", "my-rules@1.2.0 no-bar": "0" };

layer(nodeServices)("skill task: count-export-usage", (it) => {
  it.effect("the correct solution reports every rule with its library", () =>
    Effect.gen(function* correct() {
      const sent = yield* drained(METER_SOLUTIONS.correct, [true]);

      expect(sent).toStrictEqual([COUNTS]);
    }),
  );

  it.effect("a package name in place of the module URL reports nothing", () =>
    Effect.gen(function* packageName() {
      const sent = yield* drained(METER_SOLUTIONS.packageName, [true]);

      expect(sent).toStrictEqual([]);
    }),
  );
});

layer(nodeServices)("drainUsage", (it) => {
  it.effect("keeps the counts until they were taken, and sends nothing afterwards", () =>
    Effect.gen(function* keeps() {
      const sent = yield* drained(METER_SOLUTIONS.correct, [false, true, true]);

      expect(sent).toStrictEqual([COUNTS, COUNTS]);
    }),
  );
});

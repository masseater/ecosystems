import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  Predicate,
  Record as Rec,
  pipe,
} from "effect";
import { KeyValueStore } from "effect/persistence";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { afterAll, expect, test } from "vite-plus/test";

import { storeAt } from "#/local-state/index.ts";

import { usageMeter } from "./meter.ts";
import { talliesIn } from "./metrics.ts";
import { SPOOL_ENV } from "./tally.ts";
import type { Tally } from "./tally.ts";

/** @hime5 node-repo.test.usage.meter.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 node-repo.test.usage.meter.meter-url */
const METER = new URL("./meter.ts", import.meta.url).href;

/** @hime5 node-repo.test.usage.meter.one-file */
const ONE_FILE = 1;

/** @hime5 node-repo.test.usage.meter.success */
const SUCCESS = 0;

/** @hime5 node-repo.test.usage.meter.counting-program */
const COUNTING = `
import { usageMeter } from "${METER}";
const meter = usageMeter(import.meta.url);
const rules = meter.rules({
  oxlint: { meta: {}, create: (context) => context },
  textlint: (context) => context,
  unused: { meta: {}, create: () => ({}) },
});
const functions = meter.functions({ add: (a, b) => a + b, constant: 1 });
const plugins = meter.within("engine").plugins({ style: { rules: { rule: { check: () => {} } } } });
plugins.style.rules.rule.check();
rules.oxlint.create(1);
rules.oxlint.create(2);
rules.textlint(3);
functions.add(1, 2);
`;

/** @hime5 node-repo.test.usage.meter.mixed-program */
const MIXED = `
import { usageMeter } from "${METER}";
const bad = usageMeter("my-rules").functions({ bad: () => 1 });
const good = usageMeter(import.meta.url).functions({ good: () => 2 });
bad.bad();
good.good();
`;

/** @hime5 node-repo.test.usage.meter.keeping-program */
const KEEPING = `
import { usageMeter } from "${METER}";
const meta = { type: "problem" };
const rules = usageMeter(import.meta.url).rules({ rule: { meta, create: (context) => ({ context }) } });
if (rules.rule.meta !== meta || rules.rule.create(7).context !== 7) process.exitCode = 1;
`;

/** @hime5 node-repo.test.usage.meter.hooks-program */
const HOOKS = `
import { usageMeter } from "${METER}";
const meta = { type: "problem" };
const rule = {
  meta,
  create: () => "create",
  createOnce: () => "createOnce",
  check: () => "check",
  linter: () => "linter",
  fixer: () => "fixer",
};
const rules = usageMeter(import.meta.url).rules({ hooks: rule });
const returned = ["create", "createOnce", "check", "linter", "fixer"].map((name) => rules.hooks[name]());
if (rules.hooks.meta !== meta || returned.join(",") !== "create,createOnce,check,linter,fixer") process.exitCode = 1;
`;

const checked = (
  program: string,
  check: (tallies: readonly (readonly Tally[])[]) => void,
): Promise<void> =>
  services.runPromise(
    Effect.gen(function* runWithSpool() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectory({ prefix: "usage-meter-" });
      const spool = path.join(directory, "usage.db");
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const code = yield* spawner.exitCode(
        ChildProcess.make(process.execPath, ["--input-type=module", "--eval", program], {
          cwd: import.meta.dirname,
          env: { [SPOOL_ENV]: spool },
          extendEnv: true,
        }),
      );

      expect(code).toBe(SUCCESS);

      const texts = yield* Effect.gen(function* readSpool() {
        const store = yield* KeyValueStore.KeyValueStore;
        const keys = yield* store.keys;
        return yield* Effect.forEach(keys, (key) => store.get(key), {
          concurrency: "unbounded",
        }).pipe(Effect.map(Arr.filter(Predicate.isNotUndefined)));
      }).pipe(Effect.provide([storeAt(spool)]));
      const tallies = yield* Effect.forEach(texts, talliesIn, { concurrency: 1 });
      check(tallies);
    }).pipe(Effect.scoped),
  );

test("without a spool the meter returns the same objects", () => {
  const rules = { rule: { create: (): object => ({}) } };

  expect(usageMeter(import.meta.url).rules(rules)).toBe(rules);
});

test("a process with a spool writes one file with a counter per exported name", () =>
  checked(COUNTING, (tallies) => {
    expect(tallies).toHaveLength(ONE_FILE);

    const counts = pipe(
      tallies,
      Arr.flatten,
      Arr.map(({ kind, name, calls }) => [`${kind}:${name}`, calls] as const),
      Rec.fromEntries,
    );

    expect(counts).toStrictEqual({
      "rule:oxlint": 2,
      "rule:textlint": 1,
      "rule:unused": 0,
      "function:add": 1,
      "function:constant": 0,
      "rule:engine/style/rule": 1,
    });
  }));

test("a meter with a name instead of a URL does not drop other meters' counts", () =>
  checked(MIXED, (tallies) => {
    expect(tallies).toHaveLength(ONE_FILE);

    const counts = pipe(
      tallies,
      Arr.flatten,
      Arr.map(({ kind, name, calls }) => [`${kind}:${name}`, calls] as const),
      Rec.fromEntries,
    );

    expect(counts).toStrictEqual({
      "function:good": 1,
    });
  }));

test("wrapped rules keep their meta and return what the rule returns", () =>
  checked(KEEPING, (tallies) => {
    expect(tallies).toHaveLength(ONE_FILE);
  }));

test("counts every hook of a rule and returns what each hook returns", () =>
  checked(HOOKS, (tallies) => {
    expect(tallies).toHaveLength(ONE_FILE);

    const counts = pipe(
      tallies,
      Arr.flatten,
      Arr.map(({ kind, name, calls }) => [`${kind}:${name}`, calls] as const),
      Rec.fromEntries,
    );

    expect(counts).toStrictEqual({
      "rule:hooks": 5,
    });
  }));

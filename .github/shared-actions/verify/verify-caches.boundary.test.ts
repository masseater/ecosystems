import { readFileSync } from "node:fs";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { describe, expect, test } from "vite-plus/test";

import { field } from "#shared/runner.ts";

/** @hime5 ecosystems.test.verify-caches.shards */
const SHARDS: readonly string[] = ["0", "1", "2", "3"];

/** @hime5 ecosystems.test.verify-caches.cache-step */
interface CacheStep {
  readonly action: string;
  readonly condition: string;
  readonly path: string;
  readonly key: string;
  readonly fallbacks: readonly string[];
}

const textOf = (value: unknown, name: string): string => {
  const found = field(value, name);
  if (typeof found === "string") {
    return found;
  }
  return "";
};

const cacheStepOf = (step: unknown): CacheStep => {
  const given = field(step, "with");
  const fallbacks = textOf(given, "restore-keys").split("\n");
  return {
    action: textOf(step, "uses"),
    condition: textOf(step, "if"),
    path: textOf(given, "path"),
    key: textOf(given, "key"),
    fallbacks: fallbacks.filter((prefix) => prefix !== ""),
  };
};

const cacheSteps = (action: string): readonly CacheStep[] => {
  const text = readFileSync(path.join(import.meta.dirname, "action.yml"), "utf8");
  const parsed = Result.getOrThrow(Yaml.parse(text));
  const steps = field(field(parsed, "runs"), "steps");
  if (!Array.isArray(steps)) {
    throw new TypeError("steps is not an array");
  }
  return steps
    .filter((step: unknown) => textOf(step, "uses").startsWith(`actions/cache/${action}@`))
    .map((step: unknown) => cacheStepOf(step));
};

const recordsStep = (action: string): CacheStep => {
  const found = cacheSteps(action).find((step) => step.path === "node_modules/.cache/msch");
  if (found === undefined) {
    throw new TypeError(`no step has to ${action} the records of msch`);
  }
  return found;
};

const filledIn = (template: string, values: Readonly<Record<string, string>>): string => {
  let text = template;
  for (const [name, value] of Object.entries(values)) {
    text = text.replaceAll(["${{", name, "}}"].join(" "), value);
  }
  return text;
};

const inShard = (template: string, shard: string, run: string): string =>
  filledIn(template, {
    "inputs.shard": shard,
    "inputs.shards": String(SHARDS.length),
    "github.run_id": run,
    "github.run_attempt": "1",
    "github.job": "shard",
  });

const restoredBy = (shard: string, newestFirst: readonly string[]): string => {
  const prefixes = recordsStep("restore").fallbacks.map((prefix) => inShard(prefix, shard, "200"));
  const found = prefixes.flatMap((prefix) => newestFirst.filter((key) => key.startsWith(prefix)));
  const [first = "nothing"] = found;
  return first;
};

/** @hime5 ecosystems.test.verify-caches.context */
type Context = Readonly<Record<string, string>>;

const restoredIn = (context: Context): readonly string[] => {
  const excluded = new Set(Object.entries(context).map(([name, value]) => `${name} != '${value}'`));
  return cacheSteps("restore")
    .filter((step) => step.path.startsWith("node_modules/"))
    .filter(({ condition }) => !excluded.has(condition))
    .map((step) => step.path);
};

describe("a scheduled run", () => {
  test("restores nothing in which an earlier run recorded that a task passed, when it runs every task", () => {
    const daily = { "github.event_name": "schedule", "env.VP_REMOTE_CACHE": "off" };

    expect(restoredIn(daily)).toStrictEqual([]);
  });

  test("restores the records of msch when it only fills the caches", () => {
    const filling = { "github.event_name": "schedule", "env.VP_REMOTE_CACHE": "read-write" };

    expect(restoredIn(filling)).toStrictEqual(["node_modules/.cache/msch"]);
  });
});

test("each shard restores the records it saved itself, not those of the shard that ended last", () => {
  const { key } = recordsStep("save");
  const saved = SHARDS.map((shard) => inShard(key, shard, "100"));
  const restored = SHARDS.map((shard) => restoredBy(shard, saved.toReversed()));

  expect(restored).toStrictEqual(saved);
});

test("a shard that has saved no records yet starts from those of another one", () => {
  const other = "msch-0-of-1-100-1-verify";

  expect(restoredBy("3", [other])).toBe(other);
});

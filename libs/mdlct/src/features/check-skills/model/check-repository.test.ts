import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, pipe } from "effect";

import { checkRepository } from "./check-repository.ts";

const FIXTURES = join(import.meta.dirname, "../../../../fixtures");

const cases = readdirSync(FIXTURES);

describe("checkRepository", () => {
  it.each(cases)("reports what %s/expected.json lists", (name) =>
    Effect.gen(function* fixture() {
      const directory = join(FIXTURES, name);
      const expected: unknown = JSON.parse(readFileSync(join(directory, "expected.json"), "utf8"));
      const findings = yield* checkRepository(directory);
      expect(
        pipe(
          findings,
          Arr.map(({ rule, file, line }) => ({ rule, file, line })),
        ),
      ).toStrictEqual(expected);
    }).pipe(Effect.provide(NodeServices.layer), Effect.runPromise),
  );
});

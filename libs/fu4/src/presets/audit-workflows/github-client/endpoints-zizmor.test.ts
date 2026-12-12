import { isDeepStrictEqual } from "node:util";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, ManagedRuntime, Path, Schema, pipe } from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { endpointsOf } from "./endpoints.ts";

/** @hime5 fu4.test.endpoints-zizmor.host-case */
const HostCase = Schema.Struct({ id: Schema.String, host: Schema.String, api: Schema.String });

/** @hime5 fu4.test.endpoints-zizmor.recorded */
const Recorded = Schema.fromJsonString(Schema.Struct({ githubHost: Schema.Array(HostCase) }));

type Units = typeof Recorded.Type;

/** @hime5 fu4.test.endpoints-zizmor.outcome */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.endpoints-zizmor.fixture */
const FIXTURE = "fixtures/zizmor-units/units.json";

const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

const verdictOf =
  (known: readonly string[]) =>
  (outcomes: readonly Outcome[]): { unexpected: readonly Outcome[]; fixed: readonly string[] } => {
    const failing = pipe(outcomes, Arr.filter(differs));
    const failed = (outcomeId: string): boolean =>
      pipe(
        failing,
        Arr.some((outcome) => outcome.id === outcomeId),
      );
    const ids = new Set(
      pipe(
        outcomes,
        Arr.map((outcome) => outcome.id),
      ),
    );
    return {
      unexpected: pipe(
        failing,
        Arr.filter((outcome) => !Arr.contains(known, outcome.id)),
      ),
      fixed: pipe(
        known,
        Arr.filter((knownId) => ids.has(knownId) && !failed(knownId)),
      ),
    };
  };

type Case<Kind extends keyof Units> = Units[Kind][number];

const host = (found: Case<"githubHost">): Outcome => ({
  id: found.id,
  want: found.api,
  have: endpointsOf(found.host).api,
});

/** @hime5 fu4.test.endpoints-zizmor.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(path.dirname(file));
});

/** @hime5 fu4.test.endpoints-zizmor.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for GitHub hosts", () =>
  Effect.gen(function* matchesZizmorHosts() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(pipe(units.githubHost, Arr.map(host)));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

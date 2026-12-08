import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Schema,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { Coordinate } from "#/presets/audit-workflows/coordinate-model.ts";
import type { AuditInput } from "#/presets/audit-workflows/input-model.ts";

import { configurable, fixed, usageOf } from "./coordinate.ts";
import { stepView, stepsOf } from "./workflow-steps.ts";
import { normalJobsOf } from "./workflow.ts";
import {
  NOT_BUILT,
  SEQUENTIAL,
  inputFor,
  workflowOf,
  INPUT_KIND,
} from "./zizmor-units-inputs.test.support.ts";
import type { Checked } from "./zizmor-units-inputs.test.support.ts";
import { FIXTURE, Recorded, verdictOf } from "./zizmor-units.test.support.ts";
import type { Outcome, Units } from "./zizmor-units.test.support.ts";

/** One recorded zizmor unit test case of a given kind, as decoded from the fixture. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/**
 * Builds the action coordinate a recorded usage case describes, either a fixed pattern or one
 * controlled by an input.
 */
const coordinateOf = (found: Case<"coordinateUsage">): Coordinate => {
  if (found.coordinate.type === "fixed") {
    return fixed(found.coordinate.pattern);
  }
  return configurable(found.coordinate.pattern)(found.coordinate.control);
};

/**
 * Runs the coordinate against the recorded step of the workflow's first normal job and shows the
 * usage it finds, so it compares with what zizmor recorded.
 */
const usageJson =
  (found: Case<"coordinateUsage">) =>
  (input: AuditInput): unknown =>
    pipe(
      workflowOf(input),
      Option.flatMap((workflow) => Arr.head(normalJobsOf(workflow))),
      Option.flatMap((job) => Arr.get(stepsOf(job), found.step)),
      Option.map((step) => Option.getOrNull(usageOf(coordinateOf(found))(stepView(step)))),
      Option.getOrElse((): unknown => NOT_BUILT),
    );

/**
 * Builds the workflow a recorded usage case describes and pairs zizmor's recorded result with the
 * one computed here.
 */
const usageOutcome =
  (root: string) =>
  (found: Case<"coordinateUsage">): Checked =>
    Effect.map(
      inputFor({
        root,
        path: `.github/workflows/${found.id}.yml`,
        kind: INPUT_KIND.workflow,
        text: found.source,
      }),
      (input): Outcome => ({
        id: found.id,
        want: found.result,
        have: Option.match(input, { onNone: () => NOT_BUILT, onSome: usageJson(found) }),
      }),
    );

/**
 * Directory of the test file, where the recorded zizmor fixture is looked up.
 * @hime5 fu4.test.zizmor-units-usage.test-directory
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Node runtime that supplies the file system and path services to the test and is disposed after
 * it.
 * @hime5 fu4.test.zizmor-units-usage.node-runtime
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for action coordinate usage", () =>
  Effect.gen(function* matchesZizmorUsage() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const outcomes = yield* pipe(
      units.coordinateUsage,
      Effect.forEach(usageOutcome(dir), SEQUENTIAL),
    );

    expect(verdictOf([])(outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

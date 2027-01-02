import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Schema, pipe } from "effect";
import { isIdentifier, isStringLiteral } from "tsrs/ast/is";
import type { API, Type } from "tsrs/sync";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";
import { descendantsOf } from "#/syntax.ts";

import { prefetchOf } from "./memo-checker.ts";
import { openWorkspace, withProject } from "./project.ts";
import type { Project } from "./project.ts";

const stringifyUnknown = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 repo-kit.test.memo-checker.source */
const SOURCE = 'const names = ["a", "b", "c"] as const;\nexport const first = names[0];\n';

/** @hime5 repo-kit.test.memo-checker.probed-property */
const PROBED_PROPERTY = "length";

/** @hime5 repo-kit.test.memo-checker.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.memo-checker.no-requests */
const NO_REQUESTS = 0;

/** @hime5 repo-kit.test.memo-checker.start */
const START = 0;

/** @hime5 repo-kit.test.memo-checker.single-node */
const SINGLE_NODE = 1;

/** @hime5 repo-kit.test.memo-checker.single-request */
const SINGLE_REQUEST = 1;

/** @hime5 repo-kit.test.memo-checker.step */
const STEP = 1;

const idOf = (type: Type | undefined): Option.Option<number> =>
  pipe(
    Option.fromUndefinedOr(type),
    Option.map((found) => found.id),
  );

const identifiersOf = (project: Project): ReturnType<typeof descendantsOf> =>
  pipe(
    project.sourceFiles,
    Arr.flatMap((file) => descendantsOf(file)),
    Arr.filter(isIdentifier),
  );

const requestCountOf = (api: API): number => api.getTimingInfo().totals.requestCount;

const requestsDuring = (api: API, work: () => unknown): number => {
  const before = requestCountOf(api);
  const readCost = requestCountOf(api) - before;
  const started = requestCountOf(api);
  work();
  return requestCountOf(api) - started - readCost;
};

const fixtureConfig = Effect.fn(function* fixtureConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": SOURCE,
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

/** @hime5 repo-kit.test.memo-checker.answers-repeats-from-memory */
const answersRepeatsFromMemory = Effect.gen(function* answersRepeatsFromMemory() {
  const { root, config } = yield* fixtureConfig();
  const workspace = yield* openWorkspace(root, MARKER);
  const { api } = workspace.compiler;

  const outcome = yield* withProject(workspace)(config)((project) =>
    Effect.sync(() => {
      const node = pipe(identifiersOf(project), Arr.head, Option.getOrThrow);
      const first = requestsDuring(api, () => project.checker.getTypeAtLocation(node));
      const repeated = requestsDuring(api, () => project.checker.getTypeAtLocation(node));
      const raw = project.program.getProject().checker.getTypeAtLocation(node);
      return {
        first,
        repeated,
        memoized: idOf(project.checker.getTypeAtLocation(node)),
        raw: idOf(raw),
      };
    }),
  ).pipe(Effect.map(Option.getOrThrow));

  expect(outcome.first).toBeGreaterThan(NO_REQUESTS);
  expect(outcome.repeated).toBe(NO_REQUESTS);
  expect(outcome.memoized).toStrictEqual(outcome.raw);
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.memo-checker.prefetches-in-one-request */
const prefetchesInOneRequest = Effect.gen(function* prefetchesInOneRequest() {
  const { root, config } = yield* fixtureConfig();
  const workspace = yield* openWorkspace(root, MARKER);
  const { api } = workspace.compiler;

  const outcome = yield* withProject(workspace)(config)((project) =>
    Effect.sync(() => {
      const nodes = identifiersOf(project);
      const prefetched = requestsDuring(api, () => {
        prefetchOf(project.checker).typesAt(nodes);
      });
      const afterwards = requestsDuring(api, () => {
        for (const node of nodes) {
          project.checker.getTypeAtLocation(node);
        }
      });
      return { nodes: nodes.length, prefetched, afterwards };
    }),
  ).pipe(Effect.map(Option.getOrThrow));

  expect(outcome.nodes).toBeGreaterThan(SINGLE_NODE);
  expect(outcome.prefetched).toBeLessThanOrEqual(SINGLE_REQUEST);
  expect(outcome.afterwards).toBe(NO_REQUESTS);
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.memo-checker.shares-primitive-answers */
const sharesAnswersAcrossLiteralsOfOneKind = Effect.gen(
  function* sharesAnswersAcrossLiteralsOfOneKind() {
    const { root, config } = yield* fixtureConfig();
    const workspace = yield* openWorkspace(root, MARKER);
    const { api } = workspace.compiler;

    const outcome = yield* withProject(workspace)(config)((project) =>
      Effect.sync(() => {
        const literals = pipe(
          project.sourceFiles,
          Arr.flatMap((file) => descendantsOf(file)),
          Arr.filter(isStringLiteral),
          Arr.map((node) => project.checker.getTypeAtLocation(node)),
        );
        const requests = pipe(
          literals,
          Arr.map((type) =>
            requestsDuring(api, () => project.checker.getPropertyOfType(type, PROBED_PROPERTY)),
          ),
        );
        return { literals: literals.length, requests };
      }),
    ).pipe(Effect.map(Option.getOrThrow));

    expect(outcome.literals).toBeGreaterThan(SINGLE_NODE);
    expect(outcome.requests.at(START)).toBeGreaterThan(NO_REQUESTS);
    expect(Arr.drop(outcome.requests, SINGLE_REQUEST)).toStrictEqual(
      Arr.makeBy(outcome.literals - STEP, () => NO_REQUESTS),
    );
  },
).pipe(Effect.scoped);

/** @hime5 repo-kit.test.memo-checker.asks-ahead-in-one-request */
const asksAheadInOneRequest = Effect.gen(function* asksAheadInOneRequest() {
  const { root, config } = yield* fixtureConfig();
  const workspace = yield* openWorkspace(root, MARKER);
  const { api } = workspace.compiler;

  const outcome = yield* withProject(workspace)(config)((project) =>
    Effect.sync(() => {
      const prefetch = prefetchOf(project.checker);
      const types = prefetch.typesAt(identifiersOf(project));
      const asked = requestsDuring(api, () => {
        prefetch.ahead(
          "getApparentType",
          pipe(
            types,
            Arr.map((type): readonly unknown[] => [type]),
          ),
        );
      });
      const afterwards = requestsDuring(api, () => {
        for (const type of types) {
          project.checker.getApparentType(type);
        }
      });
      return { types: types.length, asked, afterwards };
    }),
  ).pipe(Effect.map(Option.getOrThrow));

  expect(outcome.types).toBeGreaterThan(SINGLE_NODE);
  expect(outcome.asked).toBeLessThanOrEqual(SINGLE_REQUEST);
  expect(outcome.afterwards).toBe(NO_REQUESTS);
}).pipe(Effect.scoped);

layer(fixtureLayer)("memoized checker", (it) => {
  it.effect("answers a repeated query without asking tsrs again", () => answersRepeatsFromMemory);

  it.effect("fetches the types of many nodes in one request", () => prefetchesInOneRequest);

  it.effect(
    "answers a property probe of one literal kind once",
    () => sharesAnswersAcrossLiteralsOfOneKind,
  );

  it.effect("asks for many queries ahead in one request", () => asksAheadInOneRequest);
});

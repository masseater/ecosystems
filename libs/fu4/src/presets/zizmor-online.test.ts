import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Array as Arr, Effect, FileSystem, ManagedRuntime, String as Str } from "effect";
import type { PlatformError } from "effect/PlatformError";
import { afterAll, expect, test } from "vite-plus/test";

import type { Diagnostic } from "#/config/index.ts";
import type { Fu4Error } from "#/errors.ts";
import { PERSONA } from "#/presets/audit-workflows/finding-model.ts";

import {
  ADVISORY,
  BRANCH_HEAD,
  COMPARE_MAIN,
  NEVER,
  ONCE,
  ORPHAN,
  OTHER_TAG,
  TAGGED,
  UPLOAD_PACK,
  checkoutRefs,
  count,
  json,
  linted,
  messageOf,
  refsBody,
  rules,
  serverOf,
} from "./zizmor-online.test.support.ts";
import type { Routes, Run, Server } from "./zizmor-online.test.support.ts";

/**
 * Node runtime shared by every online zizmor test and disposed after them.
 * @hime5 fu4.test.zizmor-online.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** Errors an online lint run can fail with. */
type Failure = Fu4Error | PlatformError;

/**
 * Creates a fresh temporary repository root for one lint run.
 * @hime5 fu4.test.zizmor-online.temp-root
 */
const tempRoot = FileSystem.FileSystem.pipe(
  Effect.flatMap((fileSystem) => fileSystem.makeTempDirectory({ prefix: "fu4-online-" })),
);

/** Lints a workflow in a new temporary root, so no cache carries over from another test. */
const lintedFresh = (
  run: Run,
): Effect.Effect<readonly Diagnostic[], Failure, FileSystem.FileSystem> =>
  tempRoot.pipe(Effect.flatMap((root) => linted(root)(run)));

/** Turns an effect into a test body that runs on the shared Node runtime. */
const inServices =
  (body: Effect.Effect<void, Failure, FileSystem.FileSystem>) => (): Promise<void> =>
    services.runPromise(body);

test(
  "flags a ref that names both a branch and a tag",
  inServices(
    Effect.gen(function* confused() {
      const server = serverOf(checkoutRefs([[BRANCH_HEAD, "refs/heads/v4"]]));
      const found = yield* lintedFresh({ uses: "actions/checkout@v4", server });

      expect(rules(found)).toContain("zizmor/ref-confusion");
    }),
  ),
);

test(
  "passes a ref that names only a tag",
  inServices(
    Effect.gen(function* tagOnly() {
      const server = serverOf(checkoutRefs([]));
      const found = yield* lintedFresh({ uses: "actions/checkout@v4", server });

      expect(rules(found)).not.toContain("zizmor/ref-confusion");
    }),
  ),
);

test(
  "flags a commit that no branch or tag contains",
  inServices(
    Effect.gen(function* impostor() {
      const server = serverOf({
        ...checkoutRefs([]),
        [`GET github.com/actions/checkout/branch_commits/${ORPHAN}`]: json({
          branches: [],
          tags: [],
        }),
      });
      const found = yield* lintedFresh({ uses: `actions/checkout@${ORPHAN}`, server });

      expect(rules(found)).toContain("zizmor/impostor-commit");
    }),
  ),
);

test(
  "passes a commit that a tag points to",
  inServices(
    Effect.gen(function* tagged() {
      const server = serverOf(checkoutRefs([]));
      const uses = `actions/checkout@${TAGGED} # v4.2.0`;
      const found = yield* lintedFresh({ uses, server, zizmor: { persona: PERSONA.auditor } });

      expect(rules(found)).not.toContain("zizmor/impostor-commit");
      expect(rules(found)).not.toContain("zizmor/stale-action-refs");
      expect(rules(found)).not.toContain("zizmor/ref-version-mismatch");
    }),
  ),
);

test(
  "flags a pinned commit that no tag points to",
  inServices(
    Effect.gen(function* stale() {
      const server = serverOf(checkoutRefs([]));
      const uses = `actions/checkout@${BRANCH_HEAD}`;
      const found = yield* lintedFresh({ uses, server, zizmor: { persona: PERSONA.auditor } });

      expect(rules(found)).toContain("zizmor/stale-action-refs");
      expect(rules(found)).not.toContain("zizmor/impostor-commit");
    }),
  ),
);

test(
  "flags a version comment that points elsewhere",
  inServices(
    Effect.gen(function* mismatched() {
      const server = serverOf(checkoutRefs([[OTHER_TAG, "refs/tags/v5.0.0"]]));
      const found = yield* lintedFresh({ uses: `actions/checkout@${TAGGED} # v5.0.0`, server });

      expect(messageOf("zizmor/ref-version-mismatch")(found)).toContain(
        "tag points to commit 444444444444",
      );
    }),
  ),
);

/**
 * Fake GitHub routes where the advisories API reports a known vulnerability for the checkout
 * action.
 */
const advisoryRoutes = (): Routes => ({
  ...checkoutRefs([]),
  "GET api.github.com/advisories": json([{ ghsa_id: ADVISORY, severity: "medium" }]),
});

test(
  "flags an action version with a known advisory",
  inServices(
    Effect.gen(function* vulnerable() {
      const server = serverOf(advisoryRoutes());
      const found = yield* lintedFresh({ uses: "actions/checkout@v4", server });
      const message = messageOf("zizmor/known-vulnerable-actions")(found);

      expect(message).toContain(ADVISORY);
      expect(message).toContain(`https://github.com/advisories/${ADVISORY}`);
    }),
  ),
);

test(
  "skips an advisory the configuration allows",
  inServices(
    Effect.gen(function* allowed() {
      const server = serverOf(advisoryRoutes());
      const zizmor = { rules: { "known-vulnerable-actions": { config: { allow: [ADVISORY] } } } };
      const found = yield* lintedFresh({ uses: "actions/checkout@v4", server, zizmor });

      expect(rules(found)).not.toContain("zizmor/known-vulnerable-actions");
    }),
  ),
);

test(
  "keeps offline audits when GitHub is unreachable",
  inServices(
    Effect.gen(function* unreachable() {
      const found = yield* lintedFresh({ uses: "actions/checkout@v4", server: serverOf({}) });

      expect(rules(found)).toContain("zizmor/unpinned-uses");
    }),
  ),
);

/**
 * Fake GitHub routes where the pinned commit is reachable from the checkout action's main branch.
 */
const reachableByMain = (): Routes => ({
  ...checkoutRefs([]),
  "GET api.github.com/repos/actions/checkout": json({ default_branch: "main" }),
  [COMPARE_MAIN]: json({ status: "behind" }),
});

/** Lists the compare API calls that the fake server received. */
const compares = (server: Server): readonly string[] =>
  Arr.filter(server.calls(), Str.includes("/compare/"));

test(
  "compares against the default branch first and remembers reachable commits",
  inServices(
    Effect.gen(function* remembered() {
      const cold = serverOf(reachableByMain());
      const warm = serverOf(reachableByMain());
      const uses = `actions/checkout@${ORPHAN}`;
      const root = yield* tempRoot;
      const first = yield* linted(root)({ uses, server: cold });
      const second = yield* linted(root)({ uses, server: warm, token: "another-token" });

      expect(rules(first)).not.toContain("zizmor/impostor-commit");
      expect(compares(cold)).toStrictEqual([COMPARE_MAIN]);
      expect(rules(second)).not.toContain("zizmor/impostor-commit");
      expect(count(COMPARE_MAIN)(warm)).toBe(NEVER);
    }),
  ),
);

test(
  "lists the refs of a repository once per run",
  inServices(
    Effect.gen(function* listedOnce() {
      const server = serverOf(checkoutRefs([]));
      yield* lintedFresh({ uses: "actions/checkout@v4", server });

      expect(count(UPLOAD_PACK)(server)).toBe(ONCE);
    }),
  ),
);

test(
  "confirms that a typosquatted repository exists",
  inServices(
    Effect.gen(function* typosquat() {
      const server = serverOf({
        "POST github.com/actoins/checkout.git/git-upload-pack": refsBody([
          [TAGGED, "refs/tags/v4"],
        ]),
      });
      const found = yield* lintedFresh({ uses: "actoins/checkout@v4", server });

      expect(messageOf("zizmor/typosquat-uses")(found)).toContain("resolves to a live repository");
    }),
  ),
);

/**
 * Path of the actions lockfile that exempts covered workflows from ref and commit checks.
 * @hime5 fu4.test.zizmor-online.lockfile
 */
const LOCKFILE = ".github/workflows/actions.lock";

/**
 * Creates a temporary root with an actions lockfile that covers the CI workflow.
 * @hime5 fu4.test.zizmor-online.locked-root
 */
const lockedRoot = FileSystem.FileSystem.pipe(
  Effect.flatMap((fileSystem) =>
    tempRoot.pipe(
      Effect.tap((root) =>
        fileSystem.makeDirectory(`${root}/.github/workflows`, { recursive: true }),
      ),
      Effect.tap((root) =>
        fileSystem.writeFileString(
          `${root}/${LOCKFILE}`,
          "workflows:\n  '.github/workflows/ci.yml': []\n",
        ),
      ),
    ),
  ),
);

test(
  "skips the ref and commit checks of a workflow that the lockfile covers",
  inServices(
    Effect.gen(function* locked() {
      const root = yield* lockedRoot;
      const server = serverOf({
        ...checkoutRefs([[BRANCH_HEAD, "refs/heads/v4"]]),
        [`GET github.com/actions/checkout/branch_commits/${ORPHAN}`]: json({
          branches: [],
          tags: [],
        }),
      });
      const confused = yield* linted(root)({ uses: "actions/checkout@v4", server });
      const impostor = yield* linted(root)({ uses: `actions/checkout@${ORPHAN}`, server });

      expect(rules(confused)).not.toContain("zizmor/ref-confusion");
      expect(rules(impostor)).not.toContain("zizmor/impostor-commit");
    }),
  ),
);

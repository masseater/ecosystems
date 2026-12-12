import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { FetchHttpClient } from "effect/http";
import type { PlatformError } from "effect/PlatformError";
import { afterAll, expect, test } from "vite-plus/test";

import { lintText } from "#/index.ts";
import type { Diagnostic, Fu4Error } from "#/index.ts";

import { zizmor } from "./presets.ts";
import type { ZizmorOptions } from "./presets.ts";

/** @hime5 fu4.test.zizmor-online.tagged-commit */
const TAGGED = "1111111111111111111111111111111111111111";

/** @hime5 fu4.test.zizmor-online.branch-head-commit */
const BRANCH_HEAD = "2222222222222222222222222222222222222222";

/** @hime5 fu4.test.zizmor-online.orphan-commit */
const ORPHAN = "3333333333333333333333333333333333333333";

/** @hime5 fu4.test.zizmor-online.other-tag-commit */
const OTHER_TAG = "4444444444444444444444444444444444444444";

/** @hime5 fu4.test.zizmor-online.advisory */
const ADVISORY = "GHSA-aaaa-bbbb-cccc";

/** @hime5 fu4.test.zizmor-online.not-found-status */
const NOT_FOUND = 404;

/** @hime5 fu4.test.zizmor-online.once */
const ONCE = 1;

/** @hime5 fu4.test.zizmor-online.never */
const NEVER = 0;

/** @hime5 fu4.test.zizmor-online.upload-pack-route */
const UPLOAD_PACK = "POST github.com/actions/checkout.git/git-upload-pack";

/** @hime5 fu4.test.zizmor-online.compare-main-route */
const COMPARE_MAIN = `GET api.github.com/repos/actions/checkout/compare/refs/heads/main...${ORPHAN}`;

/** @hime5 fu4.test.zizmor-online.flush-packet */
const FLUSH = "0000";

/** @hime5 fu4.test.zizmor-online.packet-header-width */
const HEADER = 4;

/** @hime5 fu4.test.zizmor-online.hex-radix */
const HEX = 16;

/** @hime5 fu4.test.zizmor-online.respond */
type Respond = () => Response;

/** @hime5 fu4.test.zizmor-online.routes */
type Routes = Readonly<Record<string, Respond>>;

/** @hime5 fu4.test.zizmor-online.ref-line */
type RefLine = readonly [string, string];

/** @hime5 fu4.test.zizmor-online.server */
interface Server {
  readonly routes: Routes;
  readonly calls: () => readonly string[];
  readonly record: (key: string) => void;
}

/** @hime5 fu4.test.zizmor-online.run */
interface Run {
  readonly uses: string;
  readonly server: Server;
  readonly token?: string;
  readonly zizmor?: ZizmorOptions;
}

const workflow = (uses: string): string =>
  `name: ci\non: push\npermissions: {}\njobs:\n  test:\n    name: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${uses}\n`;

const json =
  (body: unknown): Respond =>
  () =>
    Response.json(body);

const pktLine = (data: string): string =>
  `${Str.padStart(HEADER, "0")((data.length + HEADER).toString(HEX))}${data}`;

const refLine = ([oid, name]: RefLine): string => pktLine(`${oid} ${name}\n`);

const packetsOf = (refs: readonly RefLine[]): string =>
  pipe(refs, Arr.map(refLine), Arr.append(FLUSH), Arr.join(""));

const refsBody =
  (refs: readonly RefLine[]): Respond =>
  () =>
    new Response(packetsOf(refs));

/** @hime5 fu4.test.zizmor-online.base-refs */
const BASE_REFS: readonly RefLine[] = [
  [TAGGED, "refs/tags/v4.2.0"],
  [TAGGED, "refs/tags/v4"],
  [BRANCH_HEAD, "refs/heads/main"],
];

const checkoutRefs = (extra: readonly RefLine[]): Routes => ({
  [UPLOAD_PACK]: refsBody([...BASE_REFS, ...extra]),
});

const serverOf = (routes: Routes): Server => {
  const calls: string[] = [];
  return {
    routes,
    calls: () => calls,
    record: (key): void => {
      calls.push(key);
    },
  };
};

const missingRoute = (): Response => new Response("", { status: NOT_FOUND });

const fetchFor = (server: Server): typeof globalThis.fetch => {
  const fake: typeof globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const key = `${request.method} ${url.host}${url.pathname}`;
    server.record(key);
    return Promise.resolve(Option.getOrElse(Rec.get(server.routes, key), () => missingRoute)());
  };
  return fake;
};

const linted =
  (root: string) =>
  (run: Run): Effect.Effect<readonly Diagnostic[], Fu4Error> =>
    lintText({
      root,
      path: ".github/workflows/ci.yml",
      text: workflow(run.uses),
      config: zizmor(run.zizmor),
    }).pipe(
      Effect.provideService(FetchHttpClient.Fetch, fetchFor(run.server)),
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromEnv({ env: { GH_TOKEN: run.token ?? "test-token" } }),
      ),
    );

const rules = (found: readonly Diagnostic[]): readonly string[] =>
  pipe(
    found,
    Arr.map((each) => each.rule),
  );

const messageOf =
  (rule: string) =>
  (found: readonly Diagnostic[]): string =>
    pipe(
      Arr.findFirst(found, (each) => each.rule === rule),
      Option.match({ onNone: () => "", onSome: (each) => each.message }),
    );

const count =
  (key: string) =>
  (server: Server): number =>
    Arr.filter(server.calls(), (call) => call === key).length;

/** @hime5 fu4.test.zizmor-online.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.zizmor-online.failure */
type Failure = Fu4Error | PlatformError;

/** @hime5 fu4.test.zizmor-online.temp-root */
const tempRoot = FileSystem.FileSystem.pipe(
  Effect.flatMap((fileSystem) => fileSystem.makeTempDirectory({ prefix: "fu4-online-" })),
);

const lintedFresh = (
  run: Run,
): Effect.Effect<readonly Diagnostic[], Failure, FileSystem.FileSystem> =>
  tempRoot.pipe(Effect.flatMap((root) => linted(root)(run)));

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
      const found = yield* lintedFresh({ uses, server, zizmor: { persona: "auditor" } });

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
      const found = yield* lintedFresh({ uses, server, zizmor: { persona: "auditor" } });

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
      const options = { rules: { "known-vulnerable-actions": { config: { allow: [ADVISORY] } } } };
      const found = yield* lintedFresh({ uses: "actions/checkout@v4", server, zizmor: options });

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

const reachableByMain = (): Routes => ({
  ...checkoutRefs([]),
  "GET api.github.com/repos/actions/checkout": json({ default_branch: "main" }),
  [COMPARE_MAIN]: json({ status: "behind" }),
});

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

/** @hime5 fu4.test.zizmor-online.lockfile */
const LOCKFILE = ".github/workflows/actions.lock";

/** @hime5 fu4.test.zizmor-online.locked-root */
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

import {
  Array as Arr,
  ConfigProvider,
  Effect,
  Option,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { FetchHttpClient } from "effect/http";

import type { Diagnostic } from "#/config/index.ts";
import type { Fu4Error } from "#/errors.ts";
import { lintText } from "#/lint-text.test.support.ts";

import { zizmor } from "./presets.ts";
import type { ZizmorOptions } from "./presets.ts";

/** @hime5 fu4.test.zizmor-online.tagged-commit Commit that the fake checkout repository tags as v4.2.0 and v4. */
export const TAGGED = "1111111111111111111111111111111111111111";

/** @hime5 fu4.test.zizmor-online.branch-head-commit Commit at the head of main in the fake checkout repository. */
export const BRANCH_HEAD = "2222222222222222222222222222222222222222";

/** @hime5 fu4.test.zizmor-online.orphan-commit Commit no tag or branch points at, used to test impostor and stale pin checks. */
export const ORPHAN = "3333333333333333333333333333333333333333";

/** @hime5 fu4.test.zizmor-online.other-tag-commit Commit given a newer release tag by individual tests. */
export const OTHER_TAG = "4444444444444444444444444444444444444444";

/** @hime5 fu4.test.zizmor-online.advisory Security advisory id the fake GitHub API returns for a vulnerable action. */
export const ADVISORY = "GHSA-aaaa-bbbb-cccc";

/** @hime5 fu4.test.zizmor-online.not-found-status Status the fake server answers for a request no route handles. */
export const NOT_FOUND = 404;

/** @hime5 fu4.test.zizmor-online.once Expected call count when a cached request is made only on the first lint. */
export const ONCE = 1;

/** @hime5 fu4.test.zizmor-online.never Expected call count when a warm cache avoids the request entirely. */
export const NEVER = 0;

/** @hime5 fu4.test.zizmor-online.upload-pack-route Route of the git smart HTTP request that lists the refs of actions/checkout. */
export const UPLOAD_PACK = "POST github.com/actions/checkout.git/git-upload-pack";

/** @hime5 fu4.test.zizmor-online.compare-main-route Route of the API request that compares main with the orphan commit. */
export const COMPARE_MAIN = `GET api.github.com/repos/actions/checkout/compare/refs/heads/main...${ORPHAN}`;

/** @hime5 fu4.test.zizmor-online.flush-packet Git packet line that ends a ref listing. */
const FLUSH = "0000";

/** @hime5 fu4.test.zizmor-online.packet-header-width Width of the hexadecimal length prefix of a git packet line. */
const HEADER = 4;

/** @hime5 fu4.test.zizmor-online.hex-radix Radix of the packet line length prefix. */
const HEX = 16;

export type Respond = () => Response;

export type Routes = Readonly<Record<string, Respond>>;

export type RefLine = readonly [string, string];

export interface Server {
  readonly routes: Routes;
  readonly calls: () => readonly string[];
  readonly record: (key: string) => void;
}

export interface Run {
  readonly uses: string;
  readonly server: Server;
  readonly token?: string;
  readonly zizmor?: ZizmorOptions;
}

export const workflow = (uses: string): string =>
  `name: ci\non: push\npermissions: {}\njobs:\n  test:\n    name: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${uses}\n`;

export const json =
  (body: unknown): Respond =>
  () =>
    Response.json(body);

const pktLine = (data: string): string =>
  `${Str.padStart(HEADER, "0")((data.length + HEADER).toString(HEX))}${data}`;

const refLine = ([oid, name]: RefLine): string => pktLine(`${oid} ${name}\n`);

const packetsOf = (refs: readonly RefLine[]): string =>
  pipe(refs, Arr.map(refLine), Arr.append(FLUSH), Arr.join(""));

export const refsBody =
  (refs: readonly RefLine[]): Respond =>
  () =>
    new Response(packetsOf(refs));

/** @hime5 fu4.test.zizmor-online.base-refs Tags and branch that the fake checkout repository always advertises. */
export const BASE_REFS: readonly RefLine[] = [
  [TAGGED, "refs/tags/v4.2.0"],
  [TAGGED, "refs/tags/v4"],
  [BRANCH_HEAD, "refs/heads/main"],
];

export const checkoutRefs = (extra: readonly RefLine[]): Routes => ({
  [UPLOAD_PACK]: refsBody([...BASE_REFS, ...extra]),
});

export const serverOf = (routes: Routes): Server => {
  const calls: string[] = [];
  return {
    routes,
    calls: () => calls,
    record: (key): void => {
      calls.push(key);
    },
  };
};

export const missingRoute = (): Response => new Response("", { status: NOT_FOUND });

export const fetchFor = (server: Server): typeof globalThis.fetch => {
  const fake: typeof globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const key = `${request.method} ${url.host}${url.pathname}`;
    server.record(key);
    return Promise.resolve(Option.getOrElse(Rec.get(server.routes, key), () => missingRoute)());
  };
  return fake;
};

export const linted =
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

export const rules = (found: readonly Diagnostic[]): readonly string[] =>
  pipe(
    found,
    Arr.map((each) => each.rule),
  );

export const messageOf =
  (rule: string) =>
  (found: readonly Diagnostic[]): string =>
    pipe(
      Arr.findFirst(found, (each) => each.rule === rule),
      Option.match({ onNone: () => "", onSome: (each) => each.message }),
    );

export const count =
  (key: string) =>
  (server: Server): number =>
    Arr.filter(server.calls(), (call) => call === key).length;

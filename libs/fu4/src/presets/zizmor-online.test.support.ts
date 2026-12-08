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

/**
 * Commit that the fake checkout repository tags as v4.2.0 and v4.
 * @hime5 fu4.test.zizmor-online.tagged-commit
 */
export const TAGGED = "1111111111111111111111111111111111111111";

/**
 * Commit at the head of main in the fake checkout repository.
 * @hime5 fu4.test.zizmor-online.branch-head-commit
 */
export const BRANCH_HEAD = "2222222222222222222222222222222222222222";

/**
 * Commit no tag or branch points at, used to test impostor and stale pin checks.
 * @hime5 fu4.test.zizmor-online.orphan-commit
 */
export const ORPHAN = "3333333333333333333333333333333333333333";

/**
 * Commit given a newer release tag by individual tests.
 * @hime5 fu4.test.zizmor-online.other-tag-commit
 */
export const OTHER_TAG = "4444444444444444444444444444444444444444";

/**
 * Security advisory id the fake GitHub API returns for a vulnerable action.
 * @hime5 fu4.test.zizmor-online.advisory
 */
export const ADVISORY = "GHSA-aaaa-bbbb-cccc";

/**
 * Status the fake server answers for a request no route handles.
 * @hime5 fu4.test.zizmor-online.not-found-status
 */
export const NOT_FOUND = 404;

/**
 * Expected call count when a cached request is made only on the first lint.
 * @hime5 fu4.test.zizmor-online.once
 */
export const ONCE = 1;

/**
 * Expected call count when a warm cache avoids the request entirely.
 * @hime5 fu4.test.zizmor-online.never
 */
export const NEVER = 0;

/**
 * Route of the git smart HTTP request that lists the refs of actions/checkout.
 * @hime5 fu4.test.zizmor-online.upload-pack-route
 */
export const UPLOAD_PACK = "POST github.com/actions/checkout.git/git-upload-pack";

/**
 * Route of the API request that compares main with the orphan commit.
 * @hime5 fu4.test.zizmor-online.compare-main-route
 */
export const COMPARE_MAIN = `GET api.github.com/repos/actions/checkout/compare/refs/heads/main...${ORPHAN}`;

/**
 * Git packet line that ends a ref listing.
 * @hime5 fu4.test.zizmor-online.flush-packet
 */
const FLUSH = "0000";

/**
 * Width of the hexadecimal length prefix of a git packet line.
 * @hime5 fu4.test.zizmor-online.packet-header-width
 */
const HEADER = 4;

/**
 * Radix of the packet line length prefix.
 * @hime5 fu4.test.zizmor-online.hex-radix
 */
const HEX = 16;

/** Builds the response the fake server returns for a route. */
export type Respond = () => Response;

/** Fake responses keyed by method, host and path. */
export type Routes = Readonly<Record<string, Respond>>;

/** Commit and ref name advertised by the fake git server. */
export type RefLine = readonly [string, string];

/** Fake GitHub server: its routes and the requests it has recorded. */
export interface Server {
  readonly routes: Routes;
  readonly calls: () => readonly string[];
  readonly record: (key: string) => void;
}

/**
 * One lint of a workflow using an action, against a fake server, with an optional token and zizmor
 * options.
 */
export interface Run {
  readonly uses: string;
  readonly server: Server;
  readonly token?: string;
  readonly zizmor?: ZizmorOptions;
}

/** Minimal workflow text whose only step uses the given action. */
export const workflow = (uses: string): string =>
  `name: ci\non: push\npermissions: {}\njobs:\n  test:\n    name: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${uses}\n`;

/** Responds with the given body serialized as JSON. */
export const json =
  (body: unknown): Respond =>
  () =>
    Response.json(body);

/** Encodes data as a git packet line with its length prefix. */
const pktLine = (data: string): string =>
  `${Str.padStart(HEADER, "0")((data.length + HEADER).toString(HEX))}${data}`;

/** Encodes one advertised ref as a git packet line. */
const refLine = ([oid, name]: RefLine): string => pktLine(`${oid} ${name}\n`);

/** Encodes a full ref advertisement ending in a flush packet. */
const packetsOf = (refs: readonly RefLine[]): string =>
  pipe(refs, Arr.map(refLine), Arr.append(FLUSH), Arr.join(""));

/** Responds with a git ref advertisement for the given refs. */
export const refsBody =
  (refs: readonly RefLine[]): Respond =>
  () =>
    new Response(packetsOf(refs));

/**
 * Tags and branch that the fake checkout repository always advertises.
 * @hime5 fu4.test.zizmor-online.base-refs
 */
export const BASE_REFS: readonly RefLine[] = [
  [TAGGED, "refs/tags/v4.2.0"],
  [TAGGED, "refs/tags/v4"],
  [BRANCH_HEAD, "refs/heads/main"],
];

/** Routes the git ref listing of actions/checkout to the base refs plus extra ones. */
export const checkoutRefs = (extra: readonly RefLine[]): Routes => ({
  [UPLOAD_PACK]: refsBody([...BASE_REFS, ...extra]),
});

/** Creates a fake server that records every request made to it. */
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

/** Answers 404 for a request that the fake server has no route for. */
export const missingRoute = (): Response => new Response("", { status: NOT_FOUND });

/** Replaces fetch with a function that records each request and answers from the fake routes. */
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

/** Lints the workflow of a run with the zizmor preset, against the fake server and token. */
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

/** Lists the rule ids of the findings. */
export const rules = (found: readonly Diagnostic[]): readonly string[] =>
  pipe(
    found,
    Arr.map((each) => each.rule),
  );

/** Message of the first finding from a rule, or empty when there is none. */
export const messageOf =
  (rule: string) =>
  (found: readonly Diagnostic[]): string =>
    pipe(
      Arr.findFirst(found, (each) => each.rule === rule),
      Option.match({ onNone: () => "", onSome: (each) => each.message }),
    );

/** Times the fake server received a given request. */
export const count =
  (key: string) =>
  (server: Server): number =>
    Arr.filter(server.calls(), (call) => call === key).length;

import { layerTest } from "@effect/platform-node/NodeHttpServer";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Boolean as Bool,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Predicate,
  Record as Rec,
  Schema,
  Stream,
  String as Str,
} from "effect";
import type { Scope } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import type { HttpServerError } from "effect/http";
import type { PlatformError } from "effect/PlatformError";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";
import { describe, expect, test } from "vite-plus/test";

import {
  ACCEPTED,
  ACCESS_ID,
  ACCESS_ID_VARIABLE,
  ACCESS_SECRET,
  ACCESS_SECRET_VARIABLE,
  CLI_NAME,
  FAILURE,
  ISSUE_ARGUMENTS,
  ISSUE_ID,
  ISSUE_TOOL,
  LEGACY_PROTOCOL,
  METHOD_NOT_FOUND,
  SUCCESS,
  TIMEOUT,
  UNAUTHORIZED,
  WRAPPED,
} from "./skill-tasks.test.fixture.ts";

/** @hime5 veltrion.skill-tasks.rpc-arguments */
const RpcArguments = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 veltrion.skill-tasks.rpc-params */
const RpcParams = Schema.Struct({ arguments: Schema.optional(RpcArguments) });

/** @hime5 veltrion.skill-tasks.rpc-message */
const RpcMessage = Schema.Struct({
  id: Schema.optional(Schema.Finite),
  method: Schema.String,
  params: Schema.optional(RpcParams),
});

type Rpc = typeof RpcMessage.Type;

/** @hime5 veltrion.skill-tasks.response */
type Response = HttpServerResponse.HttpServerResponse;

const reply = (rpc: Rpc, body: object): Response =>
  HttpServerResponse.jsonUnsafe({ jsonrpc: "2.0", id: rpc.id, ...body });

const issueText = (id: unknown): string =>
  Bool.match(Predicate.isString(id), {
    onTrue: () => `issue ${String(id)}`,
    onFalse: () => `id must be a string, got ${typeof id}`,
  });

const argumentId = (rpc: Rpc): unknown =>
  Option.fromUndefinedOr(rpc.params).pipe(
    Option.flatMap((params) => Option.fromUndefinedOr(params.arguments)),
    Option.flatMap(Rec.get("id")),
    Option.getOrNull,
  );

const callIssue = (rpc: Rpc): Response => {
  const id = argumentId(rpc);
  return reply(rpc, {
    result: {
      isError: !Predicate.isString(id),
      content: [{ type: "text", text: issueText(id) }],
    },
  });
};

const ANSWERS: Readonly<Record<string, (rpc: Rpc) => Response>> = {
  initialize: (rpc) =>
    reply(rpc, {
      result: {
        protocolVersion: LEGACY_PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "issues", version: "1.0.0" },
      },
    }),
  "tools/list": (rpc) => reply(rpc, { result: { tools: [ISSUE_TOOL] } }),
  "tools/call": callIssue,
};

const notFound = (rpc: Rpc): Response =>
  reply(rpc, { error: { code: METHOD_NOT_FOUND, message: "Method not found" } });

const answer = (rpc: Rpc): Response =>
  Option.match(Rec.get(ANSWERS, rpc.method), {
    onNone: () => notFound(rpc),
    onSome: (respond) => respond(rpc),
  });

const acknowledge = (rpc: Rpc): Response =>
  Bool.match(Predicate.isUndefined(rpc.id), {
    onTrue: () => HttpServerResponse.empty({ status: ACCEPTED }),
    onFalse: () => answer(rpc),
  });

const handle: Effect.Effect<
  Response,
  HttpServerError.HttpServerError | Schema.SchemaError,
  HttpServerRequest.HttpServerRequest
> = Effect.gen(function* handleRequest() {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const allowed =
    request.headers["cf-access-client-id"] === ACCESS_ID &&
    request.headers["cf-access-client-secret"] === ACCESS_SECRET;
  if (!allowed) {
    return HttpServerResponse.empty({ status: UNAUTHORIZED });
  }
  const json = yield* request.json;
  const rpc = yield* Schema.decodeUnknownEffect(RpcMessage)(json);
  return acknowledge(rpc);
});

/** @hime5 veltrion.skill-tasks.routes */
const routes = HttpRouter.serve(HttpRouter.add("POST", "/mcp", handle), {
  disableLogger: true,
  disableListenLog: true,
});

/** @hime5 veltrion.skill-tasks.services */
const services = Layer.mergeAll(routes.pipe(Layer.provideMerge(layerTest)), nodeServices);

/** @hime5 veltrion.skill-tasks.services-type */
type Services = Layer.Success<typeof services> | Scope.Scope;

/** @hime5 veltrion.skill-tasks.task-error */
type TaskError = PlatformError | HttpServerError.ServeError;

/** @hime5 veltrion.skill-tasks.ran */
interface Ran {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** @hime5 veltrion.skill-tasks.wrapped-result */
interface Wrapped {
  readonly wrapped: number;
  readonly listed: boolean;
  readonly leaks: boolean;
}

/** @hime5 veltrion.skill-tasks.solution */
type Solution = (url: string, out: string) => readonly string[];

const text = <Failure>(
  stream: Stream.Stream<Uint8Array, Failure>,
): Effect.Effect<string, Failure> => stream.pipe(Stream.decodeText, Stream.mkString);

const run = (
  file: string,
  args: readonly string[],
): Effect.Effect<Ran, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* runProcess() {
      const child = yield* ChildProcess.make(file, args, {
        env: { [ACCESS_ID_VARIABLE]: ACCESS_ID, [ACCESS_SECRET_VARIABLE]: ACCESS_SECRET },
        extendEnv: true,
      });
      const [stdout, stderr, code] = yield* Effect.all(
        [text(child.stdout), text(child.stderr), child.exitCode],
        { concurrency: "unbounded" },
      );
      return { code: Number(code), stdout, stderr };
    }),
  );

/** @hime5 veltrion.skill-tasks.server-url */
const serverUrl = HttpServer.addressFormattedWith((address) => Effect.succeed(`${address}/mcp`));

const correctWrap: Solution = (url, out) => [
  "--name",
  CLI_NAME,
  "--url",
  url,
  "--auth-header",
  `CF-Access-Client-Id=${ACCESS_ID_VARIABLE}`,
  "--auth-header",
  `CF-Access-Client-Secret=${ACCESS_SECRET_VARIABLE}`,
  "--out",
  out,
];

const valuesInsteadOfNames: Solution = (url, out) => [
  "--name",
  CLI_NAME,
  "--url",
  url,
  "--auth-header",
  `CF-Access-Client-Id=${ACCESS_ID}`,
  "--auth-header",
  `CF-Access-Client-Secret=${ACCESS_SECRET}`,
  "--out",
  out,
];

const wrapWith = (
  solution: Solution,
): Effect.Effect<{ readonly out: string; readonly code: number }, TaskError, Services> =>
  Effect.gen(function* wrapServer() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fileSystem.makeTempDirectoryScoped();
    const out = path.join(directory, CLI_NAME);
    const launcher = path.join(import.meta.dirname, "..", "bin", "veltrion.ts");
    const url = yield* serverUrl;
    const result = yield* run(process.execPath, [launcher, "wrap", ...solution(url, out)]);
    return { out, code: result.code };
  });

const wrapAndList = (solution: Solution): Effect.Effect<Wrapped, TaskError, Services> =>
  Effect.gen(function* listWrapped() {
    const { out, code } = yield* wrapWith(solution);
    if (code !== SUCCESS) {
      return { wrapped: code, listed: false, leaks: false };
    }
    const fileSystem = yield* FileSystem.FileSystem;
    const tools = yield* run(out, ["tools"]);
    const bytes = yield* fileSystem.readFileString(out, "latin1");
    return {
      wrapped: code,
      listed: tools.code === SUCCESS && Str.includes(ISSUE_TOOL.name)(tools.stdout),
      leaks: Str.includes(ACCESS_ID)(bytes) || Str.includes(ACCESS_SECRET)(bytes),
    };
  });

const callWith = (args: readonly string[]): Effect.Effect<Ran, TaskError, Services> =>
  Effect.gen(function* callTool() {
    const { out } = yield* wrapWith(correctWrap);
    return yield* run(out, args);
  });

const runTask = <Value>(effect: Effect.Effect<Value, TaskError, Services>): Promise<Value> =>
  Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(services)));

describe("skill task: wrap-mcp-server", () => {
  test(
    "the correct flags wrap a CLI that reaches the server and stores no secret",
    () => expect(runTask(wrapAndList(correctWrap))).resolves.toStrictEqual(WRAPPED),
    TIMEOUT,
  );

  test(
    "passing the secret values instead of the variable names fails the check",
    () =>
      expect(runTask(wrapAndList(valuesInsteadOfNames))).resolves.toStrictEqual({
        wrapped: FAILURE,
        listed: false,
        leaks: false,
      }),
    TIMEOUT,
  );
});

describe("skill task: call-wrapped-mcp-cli", () => {
  test(
    "a JSON argument keeps the id a string",
    () =>
      expect(runTask(callWith([ISSUE_TOOL.name, ISSUE_ARGUMENTS]))).resolves.toStrictEqual({
        code: SUCCESS,
        stdout: `issue ${ISSUE_ID}\n`,
        stderr: "",
      }),
    TIMEOUT,
  );

  test(
    "a flag turns the id into a number and fails the check",
    () =>
      expect(runTask(callWith([ISSUE_TOOL.name, "--id", ISSUE_ID]))).resolves.toStrictEqual({
        code: FAILURE,
        stdout: "",
        stderr: `id must be a string, got number\nNext: ${CLI_NAME} schema ${ISSUE_TOOL.name}\n`,
      }),
    TIMEOUT,
  );
});

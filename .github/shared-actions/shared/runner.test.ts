import { once } from "node:events";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import {
  BROKER_AUDIENCE,
  appendTo,
  brokerJsonWithRetry,
  env,
  field,
  mask,
  oidcToken,
  optionalEnv,
  stringField,
} from "./runner.ts";
import type { HttpFetch } from "./runner.ts";

/** @hime5 ecosystems.test.runner.loopback */
const LOOPBACK = "127.0.0.1";

/** @hime5 ecosystems.test.runner.any-port */
const ANY_PORT = 0;

/** @hime5 ecosystems.test.runner.initial-calls */
const INITIAL_CALLS = 0;

/** @hime5 ecosystems.test.runner.first-call */
const FIRST_CALL = 0;

/** @hime5 ecosystems.test.runner.initial-connections */
const INITIAL_CONNECTIONS = 0;

/** @hime5 ecosystems.test.runner.numeric-field */
const NUMERIC_FIELD = 1;

/** @hime5 ecosystems.test.runner.step */
const STEP = 1;

/** @hime5 ecosystems.test.runner.single-call */
const SINGLE_CALL = 1;

/** @hime5 ecosystems.test.runner.dropped-connections */
const DROPPED_CONNECTIONS = 2;

/** @hime5 ecosystems.test.runner.calls-until-answer */
const CALLS_UNTIL_ANSWER = 3;

/** @hime5 ecosystems.test.runner.call-limit */
const CALL_LIMIT = 4;

/** @hime5 ecosystems.test.runner.status-ok */
const STATUS_OK = 200;

/** @hime5 ecosystems.test.runner.status-forbidden */
const STATUS_FORBIDDEN = 403;

/** @hime5 ecosystems.test.runner.status-too-many-requests */
const STATUS_TOO_MANY_REQUESTS = 429;

/** @hime5 ecosystems.test.runner.status-internal-error */
const STATUS_INTERNAL_ERROR = 500;

/** @hime5 ecosystems.test.runner.status-bad-gateway */
const STATUS_BAD_GATEWAY = 502;

/** @hime5 ecosystems.test.runner.status-unavailable */
const STATUS_UNAVAILABLE = 503;

/** @hime5 ecosystems.test.runner.delay-first */
const DELAY_FIRST = 1000;

/** @hime5 ecosystems.test.runner.delay-second */
const DELAY_SECOND = 2000;

/** @hime5 ecosystems.test.runner.delay-third */
const DELAY_THIRD = 4000;

/** @hime5 ecosystems.test.runner.custom-initial-delay */
const CUSTOM_INITIAL_DELAY = 250;

/** @hime5 ecosystems.test.runner.custom-second-delay */
const CUSTOM_SECOND_DELAY = 500;

/** @hime5 ecosystems.test.runner.custom-third-delay */
const CUSTOM_THIRD_DELAY = 1000;

/** @hime5 ecosystems.test.runner.wake-url */
const WAKE_URL = "https://credentials.masseater.dev/queue/wake";

/** @hime5 ecosystems.test.runner.captured-request */
interface CapturedRequest {
  readonly url: string;
  readonly authorization: string;
}

const written = (entries: Readonly<Record<string, string>>): string => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "runner-"));
  const file = path.join(directory.path, "env");
  process.env["RUNNER_TEST_FILE"] = file;
  appendTo("RUNNER_TEST_FILE", entries);
  return readFileSync(file, "utf8");
};

const withOidcEnv = async <Result>(
  url: string,
  requestToken: string,
  action: () => Promise<Result>,
): Promise<Result> => {
  const previousUrl = process.env["ACTIONS_ID_TOKEN_REQUEST_URL"];
  const previousToken = process.env["ACTIONS_ID_TOKEN_REQUEST_TOKEN"];
  process.env["ACTIONS_ID_TOKEN_REQUEST_URL"] = url;
  process.env["ACTIONS_ID_TOKEN_REQUEST_TOKEN"] = requestToken;
  try {
    return await action();
  } finally {
    process.env["ACTIONS_ID_TOKEN_REQUEST_URL"] = previousUrl ?? "";
    process.env["ACTIONS_ID_TOKEN_REQUEST_TOKEN"] = previousToken ?? "";
  }
};

const closeServer = async (server: ReturnType<typeof createServer>): Promise<void> => {
  server.close();
  server.closeAllConnections();
  await once(server, "close");
};

const portOf = (server: ReturnType<typeof createServer>): number => {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("expected an AddressInfo port");
  }
  return address.port;
};

const withHttpServer = async <Result>(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
  action: (baseUrl: string) => Promise<Result>,
): Promise<Result> => {
  const server = createServer(handler);
  server.listen(ANY_PORT, LOOPBACK);
  await once(server, "listening");
  try {
    return await action(`http://${LOOPBACK}:${String(portOf(server))}/oidc?api-version=2.0`);
  } finally {
    await closeServer(server);
  }
};

const recordDelays = (): {
  readonly delays: number[];
  readonly sleep: (ms: number) => Promise<void>;
} => {
  const delays: number[] = [];
  return {
    delays,
    sleep: (ms: number): Promise<void> => {
      delays.push(ms);
      return Promise.resolve();
    },
  };
};

test("a single-line value is written as name=value", () => {
  expect(written({ NAME: "value" })).toBe("NAME=value\n");
});

const masked = (value: string): readonly string[] => {
  const lines: string[] = [];
  const original = console.log;
  console.log = (...parts: readonly unknown[]): void => {
    lines.push(parts.map(String).join(" "));
  };
  try {
    mask(value);
    return lines;
  } finally {
    console.log = original;
  }
};

test("mask prints a single-line value as a workflow command", () => {
  expect(masked("secret")).toStrictEqual(["::add-mask::secret"]);
});

test("mask escapes percent and carriage return on each line and skips empty lines", () => {
  expect(masked("first%0A\n\nsecond\rthird")).toStrictEqual([
    "::add-mask::first%250A",
    "::add-mask::second%0Dthird",
  ]);
});

test("mask removes the carriage return of a CRLF line ending so the logged line is hidden", () => {
  expect(masked("first\r\nsecond\r\n")).toStrictEqual(["::add-mask::first", "::add-mask::second"]);
});

test("a multi-line value is written with a delimiter so its lines stay in one variable", () => {
  const text = written({ KEY: "first line\nsecond line" });
  const [header, first, second, footer] = text.trimEnd().split("\n");

  expect(header).toMatch(/^KEY<<ghadelimiter_[0-9a-f-]+$/u);
  expect(first).toBe("first line");
  expect(second).toBe("second line");
  expect(header).toBe(`KEY<<${footer}`);
});

test("env, optionalEnv, field and stringField validate inputs", () => {
  process.env["RUNNER_TEST_PRESENT"] = "ok";
  process.env["RUNNER_TEST_EMPTY"] = "";

  expect(env("RUNNER_TEST_PRESENT")).toBe("ok");
  expect(optionalEnv("RUNNER_TEST_PRESENT")).toBe("ok");
  expect(optionalEnv("RUNNER_TEST_EMPTY")).toBeUndefined();
  expect(() => env("RUNNER_TEST_EMPTY")).toThrow("RUNNER_TEST_EMPTY is not set");
  expect(field({ value: NUMERIC_FIELD }, "value")).toBe(NUMERIC_FIELD);
  expect(() => field("not-an-object", "value")).toThrow("expected an object with value");
  expect(stringField({ value: "token" }, "value")).toBe("token");
  expect(() => stringField({ value: NUMERIC_FIELD }, "value")).toThrow("value is not a string");
});

const responseBody = (status: number): string => {
  if (status === STATUS_OK) {
    return JSON.stringify({ value: "oidc-5xx-ok" });
  }
  return JSON.stringify({ error: "down" });
};

const runFixedStatusOidc = async (
  status: number,
  body: string,
): Promise<{
  readonly calls: number;
  readonly delays: readonly number[];
  readonly error: Error;
}> => {
  let calls = INITIAL_CALLS;
  const { delays, sleep } = recordDelays();
  try {
    await withHttpServer(
      (_request, response) => {
        calls += STEP;
        response.statusCode = status;
        response.end(body);
      },
      (baseUrl) =>
        withOidcEnv(baseUrl, "request-secret", () => oidcToken(BROKER_AUDIENCE, { sleep })),
    );
    throw new Error("expected oidcToken to fail");
  } catch (error) {
    if (error instanceof Error) {
      return { calls, delays, error };
    }
    throw error;
  }
};

test("oidcToken retries 5xx responses with exponential backoff and sends bearer auth and audience", async () => {
  const seen: CapturedRequest[] = [];
  const statuses = [STATUS_UNAVAILABLE, STATUS_BAD_GATEWAY, STATUS_OK];
  const { delays, sleep } = recordDelays();
  const token = await withHttpServer(
    (request, response) => {
      const status = statuses[seen.length] ?? STATUS_OK;
      seen.push({
        url: request.url ?? "",
        authorization: request.headers.authorization ?? "",
      });
      response.statusCode = status;
      response.setHeader("content-type", "application/json");
      response.end(responseBody(status));
    },
    (baseUrl) =>
      withOidcEnv(baseUrl, "request-secret", () => oidcToken(BROKER_AUDIENCE, { sleep })),
  );

  expect(token).toBe("oidc-5xx-ok");
  expect(seen).toHaveLength(CALLS_UNTIL_ANSWER);
  expect(seen[FIRST_CALL]).toStrictEqual({
    url: `/oidc?api-version=2.0&audience=${BROKER_AUDIENCE}`,
    authorization: "bearer request-secret",
  });
  expect(delays).toStrictEqual([DELAY_FIRST, DELAY_SECOND]);
});

test("oidcToken retries dropped network connections with exponential backoff until recovery", async () => {
  let connections = INITIAL_CONNECTIONS;
  const { delays, sleep } = recordDelays();
  const token = await withHttpServer(
    (request, response) => {
      connections += STEP;
      if (connections <= DROPPED_CONNECTIONS) {
        request.socket.destroy();
        return;
      }
      response.statusCode = STATUS_OK;
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ value: "oidc-network-ok" }));
    },
    (baseUrl) =>
      withOidcEnv(baseUrl, "request-secret", () => oidcToken(BROKER_AUDIENCE, { sleep })),
  );

  expect(token).toBe("oidc-network-ok");
  expect(connections).toBe(CALLS_UNTIL_ANSWER);
  expect(delays).toStrictEqual([DELAY_FIRST, DELAY_SECOND]);
});

test("oidcToken retries DNS failures with exponential backoff and rethrows once attempts are exhausted", async () => {
  let calls = INITIAL_CALLS;
  const { delays, sleep } = recordDelays();
  const dnsFailure = new TypeError(
    "fetch failed: getaddrinfo ENOTFOUND token.actions.githubusercontent.com",
  );
  const failingFetch: HttpFetch = () => {
    calls += STEP;
    return Promise.reject(dnsFailure);
  };

  await expect(
    withOidcEnv("https://oidc.invalid/token?api-version=2.0", "request-secret", () =>
      oidcToken(BROKER_AUDIENCE, {
        initialDelayMs: CUSTOM_INITIAL_DELAY,
        fetch: failingFetch,
        sleep,
      }),
    ),
  ).rejects.toThrow("ENOTFOUND");

  expect(calls).toBe(CALL_LIMIT);
  expect(delays).toStrictEqual([CUSTOM_INITIAL_DELAY, CUSTOM_SECOND_DELAY, CUSTOM_THIRD_DELAY]);
});

test("oidcToken fails immediately on 4xx responses without sleeping or retrying", async () => {
  const outcome = await runFixedStatusOidc(STATUS_FORBIDDEN, "forbidden");

  expect(outcome.error.message).toBe(`the OIDC token request returned ${String(STATUS_FORBIDDEN)}`);
  expect(outcome.calls).toBe(SINGLE_CALL);
  expect(outcome.delays).toStrictEqual([]);
});

test("oidcToken stops retrying 5xx responses after exhausting all attempts", async () => {
  const outcome = await runFixedStatusOidc(STATUS_INTERNAL_ERROR, "internal error");

  expect(outcome.error.message).toBe(
    `the OIDC token request returned ${String(STATUS_INTERNAL_ERROR)}`,
  );
  expect(outcome.calls).toBe(CALL_LIMIT);
  expect(outcome.delays).toStrictEqual([DELAY_FIRST, DELAY_SECOND, DELAY_THIRD]);
});

const emptyJsonFetch: HttpFetch = () => Promise.resolve(Response.json({}));

/** @hime5 ecosystems.test.runner.broker-outcome */
interface BrokerOutcome {
  readonly urls: readonly string[];
  readonly delays: readonly number[];
  readonly answer: unknown;
}

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
};

const askBroker = async (statuses: readonly number[]): Promise<BrokerOutcome> => {
  const urls: string[] = [];
  const { delays, sleep } = recordDelays();
  const fetchImpl: HttpFetch = (url) => {
    const status = statuses[urls.length] ?? STATUS_OK;
    urls.push(url);
    return Promise.resolve(Response.json({ status }, { status }));
  };
  const answer = await brokerJsonWithRetry(
    "/queue/wake",
    { method: "POST", headers: { authorization: "Bearer jwt" } },
    { fetch: fetchImpl, sleep },
  ).catch(errorMessage);
  return { urls, delays, answer };
};

test("brokerJsonWithRetry waits longer before every new request to a broker that is down", async () => {
  const outcome = await askBroker([STATUS_INTERNAL_ERROR, STATUS_UNAVAILABLE]);

  expect(outcome).toStrictEqual({
    urls: [WAKE_URL, WAKE_URL, WAKE_URL],
    delays: [DELAY_FIRST, DELAY_SECOND],
    answer: { status: STATUS_OK },
  });
});

test("brokerJsonWithRetry asks again after an answer that asks for fewer requests", async () => {
  const outcome = await askBroker([STATUS_TOO_MANY_REQUESTS]);

  expect(outcome).toStrictEqual({
    urls: [WAKE_URL, WAKE_URL],
    delays: [DELAY_FIRST],
    answer: { status: STATUS_OK },
  });
});

test("brokerJsonWithRetry fails at once when the broker grants nothing", async () => {
  const outcome = await askBroker([STATUS_FORBIDDEN]);

  expect(outcome).toStrictEqual({
    urls: [WAKE_URL],
    delays: [],
    answer: `POST /queue/wake returned ${String(STATUS_FORBIDDEN)}`,
  });
});

test("brokerJsonWithRetry gives up after four requests to a broker that stays down", async () => {
  const outcome = await askBroker(Array.from({ length: CALL_LIMIT }, () => STATUS_INTERNAL_ERROR));

  expect(outcome).toStrictEqual({
    urls: [WAKE_URL, WAKE_URL, WAKE_URL, WAKE_URL],
    delays: [DELAY_FIRST, DELAY_SECOND, DELAY_THIRD],
    answer: `POST /queue/wake returned ${String(STATUS_INTERNAL_ERROR)}`,
  });
});

test("brokerJsonWithRetry rejects paths that escape the broker origin", async () => {
  await expect(
    brokerJsonWithRetry("//evil.example/steal", { headers: {} }, { fetch: emptyJsonFetch }),
  ).rejects.toThrow("broker path must stay on https://credentials.masseater.dev");
});

import { expect, test } from "vite-plus/test";

import { BROKER_AUDIENCE } from "#shared/runner.ts";
import type { Request } from "#shared/runner.ts";

import { wakeQueue } from "./poke.ts";

/** @hime5 ecosystems.test.poke.recorded-request */
interface RecordedRequest {
  readonly path: string;
  readonly init: Request;
}

/** @hime5 ecosystems.test.poke.landed-count */
const LANDED_COUNT = 2;

test("wakeQueue exchanges OIDC token, posts to /queue/wake, and logs the JSON payload", async () => {
  const audiences: string[] = [];
  const requests: RecordedRequest[] = [];
  const logs: string[] = [];
  const payload = { landed: LANDED_COUNT, queued: ["pr-1", "pr-2"] };

  const result = await wakeQueue({
    requestOidcToken: (audience) => {
      audiences.push(audience);
      return Promise.resolve("oidc-token-123");
    },
    requestBroker: (brokerPath, init) => {
      requests.push({ path: brokerPath, init });
      return Promise.resolve(payload);
    },
    log: (line) => {
      logs.push(line);
    },
  });

  expect(result).toStrictEqual(payload);
  expect(audiences).toStrictEqual([BROKER_AUDIENCE]);
  expect(requests).toStrictEqual([
    {
      path: "/queue/wake",
      init: {
        method: "POST",
        headers: { authorization: "Bearer oidc-token-123" },
      },
    },
  ]);
  expect(logs).toStrictEqual([JSON.stringify(payload)]);
});

test("wakeQueue propagates OIDC failure without calling the broker", async () => {
  const requests: RecordedRequest[] = [];
  const logs: string[] = [];

  await expect(
    wakeQueue({
      requestOidcToken: () => Promise.reject(new Error("oidc down")),
      requestBroker: (brokerPath, init) => {
        requests.push({ path: brokerPath, init });
        return Promise.resolve({});
      },
      log: (line) => {
        logs.push(line);
      },
    }),
  ).rejects.toThrow("oidc down");

  expect(requests).toStrictEqual([]);
  expect(logs).toStrictEqual([]);
});

test("wakeQueue propagates broker failure without logging", async () => {
  const logs: string[] = [];

  await expect(
    wakeQueue({
      requestOidcToken: () => Promise.resolve("oidc-token-123"),
      requestBroker: () => Promise.reject(new Error("POST /queue/wake returned 503")),
      log: (line) => {
        logs.push(line);
      },
    }),
  ).rejects.toThrow("POST /queue/wake returned 503");

  expect(logs).toStrictEqual([]);
});

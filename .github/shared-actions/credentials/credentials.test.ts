import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { BROKER_AUDIENCE, appendTo } from "#shared/runner.ts";
import type { Request } from "#shared/runner.ts";

import { credentialsFrom, credentialsPath, runCredentials } from "./credentials.ts";

/** @hime5 ecosystems.test.credentials.sample-number */
const SAMPLE_NUMBER = 42;

/** @hime5 ecosystems.test.credentials.recorded-call */
interface RecordedCall {
  readonly path: string;
  readonly init: Request;
}

test("credentialsPath builds the root path when only is omitted or blank", () => {
  expect(credentialsPath()).toBe("/");
  expect(credentialsPath("")).toBe("/");
  expect(credentialsPath(" , ")).toBe("/");
});

test("credentialsPath trims comma-separated kinds into the only query parameter", () => {
  expect(credentialsPath("github")).toBe("/?only=github");
  expect(credentialsPath(" atproto , github ")).toBe("/?only=atproto,github");
});

/** @hime5 ecosystems.test.credentials.answer */
const ANSWER = {
  claudeCodeOauthToken: "claude-tok",
  token: "cf-tok",
  accountId: "cf-acc",
  githubToken: "gh-tok",
  futureToken: "future-tok",
  secrets: {
    VALID_SECRET_1: "hub-val",
    EMPTY_SECRET: "",
    lowercase: "ignored",
    "BAD-NAME": "ignored",
    NON_STRING: SAMPLE_NUMBER,
  },
};

test("credentialsFrom masks every value, and exports the ones that it knows", () => {
  expect(credentialsFrom(ANSWER)).toStrictEqual({
    masked: ["claude-tok", "cf-tok", "cf-acc", "gh-tok", "future-tok", "hub-val"],
    entries: {
      CLAUDE_CODE_OAUTH_TOKEN: "claude-tok",
      CLOUDFLARE_API_TOKEN: "cf-tok",
      CLOUDFLARE_ACCOUNT_ID: "cf-acc",
      GITHUB_APP_TOKEN: "gh-tok",
      VALID_SECRET_1: "hub-val",
    },
    missing: [],
  });
});

test.each([
  { only: "", answer: {}, missing: [] },
  { only: "github, cloudflare, shared, secrets", answer: ANSWER, missing: [] },
  { only: "github, atproto, npm", answer: ANSWER, missing: ["atproto", "npm"] },
  { only: "github", answer: { githubToken: "" }, missing: ["github"] },
  { only: "cloudflare", answer: { token: "cf-tok" }, missing: ["cloudflare"] },
  { only: "secrets", answer: { secrets: {} }, missing: ["secrets"] },
])("credentialsFrom names the kinds of '$only' that $answer lacks", ({ only, answer, missing }) => {
  expect(credentialsFrom(answer, only).missing).toStrictEqual(missing);
});

test("credentialsFrom exports the AT Protocol app password as ATP_APP_PASSWORD", () => {
  const issued = "atp-tok";

  expect(credentialsFrom({ atpAppPassword: issued }, "atproto")).toStrictEqual({
    masked: [issued],
    entries: { ATP_APP_PASSWORD: issued },
    missing: [],
  });
});

test("credentialsFrom tolerates missing or non-record secrets", () => {
  const plan = credentialsFrom({ githubToken: "gh-only" });

  expect(plan).toStrictEqual({
    masked: ["gh-only"],
    entries: { GITHUB_APP_TOKEN: "gh-only" },
    missing: [],
  });
});

const readOnlyEnv = (name: string): string | undefined => {
  if (name === "ONLY") {
    return "github, secrets";
  }
  return undefined;
};

const withTempGithubEnv = async <Result>(
  action: (envFile: string) => Promise<Result>,
): Promise<Result> => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "credentials-"));
  const envFile = path.join(directory.path, "github-env");
  const previousEnv = process.env["GITHUB_ENV"];
  process.env["GITHUB_ENV"] = envFile;
  try {
    return await action(envFile);
  } finally {
    process.env["GITHUB_ENV"] = previousEnv ?? "";
  }
};

test("runCredentials exchanges OIDC token with broker, masks values, and appends to GITHUB_ENV", async () => {
  const audiences: string[] = [];
  const brokerCalls: RecordedCall[] = [];
  const masked: string[] = [];
  const writtenEnv = await withTempGithubEnv(async (envFile) => {
    await runCredentials({
      readOptionalEnv: readOnlyEnv,
      requestOidcToken: (audience) => {
        audiences.push(audience);
        return Promise.resolve("oidc-jwt");
      },
      requestBroker: (brokerPath, init) => {
        brokerCalls.push({ path: brokerPath, init });
        return Promise.resolve({
          githubToken: "gh-value",
          secrets: { EXTRA_TOKEN: "extra-value" },
        });
      },
      maskValue: (value) => {
        masked.push(value);
      },
      writeEnv: appendTo,
    });
    return readFileSync(envFile, "utf8");
  });

  expect(audiences).toStrictEqual([BROKER_AUDIENCE]);
  expect(brokerCalls).toStrictEqual([
    {
      path: "/?only=github,secrets",
      init: { method: "POST", headers: { authorization: "Bearer oidc-jwt" } },
    },
  ]);
  expect(masked).toStrictEqual(["gh-value", "extra-value"]);
  expect(writtenEnv).toBe("GITHUB_APP_TOKEN=gh-value\nEXTRA_TOKEN=extra-value\n");
});

test("runCredentials fails with the name of a kind that the broker does not grant", async () => {
  const masked: string[] = [];
  const written: string[] = [];
  const asked = runCredentials({
    readOptionalEnv: readOnlyEnv,
    requestOidcToken: () => Promise.resolve("oidc-jwt"),
    requestBroker: () => Promise.resolve({ secrets: { EXTRA_TOKEN: "extra-value" } }),
    maskValue: (value) => {
      masked.push(value);
    },
    writeEnv: (variable) => {
      written.push(variable);
    },
  });

  await expect(asked).rejects.toThrow("the credential broker grants this job no github");
  expect({ masked, written }).toStrictEqual({ masked: ["extra-value"], written: [] });
});

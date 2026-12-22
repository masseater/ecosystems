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
  expect(credentialsPath(" npm , github ")).toBe("/?only=npm,github");
});

test("credentialsFrom omits NODE_AUTH_TOKEN unless npm is requested and filters invalid hub secret names", () => {
  const response = {
    claudeCodeOauthToken: "claude-tok",
    token: "cf-tok",
    accountId: "cf-acc",
    githubToken: "gh-tok",
    npmToken: "npm-tok",
    secrets: {
      VALID_SECRET_1: "hub-val",
      EMPTY_SECRET: "",
      lowercase: "ignored",
      "BAD-NAME": "ignored",
      NON_STRING: SAMPLE_NUMBER,
    },
  };

  const withoutNpm = credentialsFrom(response, "github");

  expect(withoutNpm.entries).toStrictEqual({
    CLAUDE_CODE_OAUTH_TOKEN: "claude-tok",
    CLOUDFLARE_API_TOKEN: "cf-tok",
    CLOUDFLARE_ACCOUNT_ID: "cf-acc",
    GITHUB_APP_TOKEN: "gh-tok",
    VALID_SECRET_1: "hub-val",
  });
  expect(withoutNpm.masked).toStrictEqual([
    "claude-tok",
    "cf-tok",
    "cf-acc",
    "gh-tok",
    "npm-tok",
    "hub-val",
  ]);

  const withNpm = credentialsFrom(response, "github, npm");

  expect(withNpm.entries).toStrictEqual({
    CLAUDE_CODE_OAUTH_TOKEN: "claude-tok",
    CLOUDFLARE_API_TOKEN: "cf-tok",
    CLOUDFLARE_ACCOUNT_ID: "cf-acc",
    GITHUB_APP_TOKEN: "gh-tok",
    NODE_AUTH_TOKEN: "npm-tok",
    VALID_SECRET_1: "hub-val",
  });
});

test("credentialsFrom exports the AT Protocol app password as ATP_APP_PASSWORD", () => {
  const issued = "atp-tok";

  expect(credentialsFrom({ atpAppPassword: issued }, "atproto")).toStrictEqual({
    masked: [issued],
    entries: { ATP_APP_PASSWORD: issued },
  });
});

test("credentialsFrom tolerates missing or non-record secrets", () => {
  const plan = credentialsFrom({ githubToken: "gh-only" });

  expect(plan).toStrictEqual({
    masked: ["gh-only"],
    entries: { GITHUB_APP_TOKEN: "gh-only" },
  });
});

const readOnlyEnv = (name: string): string | undefined => {
  if (name === "ONLY") {
    return "npm, github";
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
          npmToken: "npm-value",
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
      path: "/?only=npm,github",
      init: { method: "POST", headers: { authorization: "Bearer oidc-jwt" } },
    },
  ]);
  expect(masked).toStrictEqual(["gh-value", "npm-value", "extra-value"]);
  expect(writtenEnv).toBe(
    "GITHUB_APP_TOKEN=gh-value\nNODE_AUTH_TOKEN=npm-value\nEXTRA_TOKEN=extra-value\n",
  );
});

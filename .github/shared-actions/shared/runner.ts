import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";

/**
 * Largest command output an action reads, set to 256 MiB so large gh api responses are not cut off.
 * @hime5 ecosystems.runner.max-output-bytes
 */
const MAX_OUTPUT_BYTES = 268_435_456;

/** Reads a required environment variable of the action, failing when it is unset or empty. */
export const env = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is not set`);
  }
  return value;
};

/** Reads an environment variable that may be absent, treating an empty value as unset. */
export const optionalEnv = (name: string): string | undefined => {
  const value = process.env[name];
  if (value === undefined || value === "") {
    return undefined;
  }
  return value;
};

/** Extra environment variables and working directory for a child command. */
export interface RunOptions {
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
}

/**
 * Runs a command synchronously and returns its trimmed standard output, with errors shown on the
 * job log.
 */
export const run = (
  command: string,
  args: readonly string[],
  { env: extraEnv = {}, cwd = "." }: RunOptions = {},
): string =>
  execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: MAX_OUTPUT_BYTES,
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

/** Calls the GitHub API through the gh CLI with a given token and parses the JSON reply. */
export const ghJson = (args: readonly string[], token: string): unknown =>
  JSON.parse(run("gh", ["api", ...args], { env: { GH_TOKEN: token } }));

/** Tells GitHub Actions to hide every line of a secret in the job log. */
export const mask = (value: string): void => {
  for (const line of value.split("\n")) {
    if (line !== "") {
      console.log(`::add-mask::${line}`);
    }
  }
};

/**
 * Formats a key and value for a GitHub Actions file command, using a random heredoc delimiter for
 * multiline values.
 */
const entryText = (key: string, value: string): string => {
  if (!value.includes("\n")) {
    return `${key}=${value}\n`;
  }
  const delimiter = `ghadelimiter_${randomUUID()}`;
  return `${key}<<${delimiter}\n${value}\n${delimiter}\n`;
};

/** Appends key-value entries to a GitHub Actions file such as GITHUB_OUTPUT or GITHUB_ENV. */
export const appendTo = (variable: string, entries: Readonly<Record<string, string>>): void => {
  const lines = Object.entries(entries).map(([key, value]) => entryText(key, value));
  appendFileSync(env(variable), lines.join(""));
};

/** Method, headers and body of a call to the credential broker. */
export interface Request {
  readonly method?: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

/**
 * Process exit code an action uses to fail its step.
 * @hime5 ecosystems.runner.exit-failure
 */
export const EXIT_FAILURE = 1;

/** Calls the credential broker and throws when it does not answer with success. */
const brokerOk = async (path: string, init: Request): Promise<Response> => {
  const response = await fetch(`https://credentials.masseater.dev${path}`, init);
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} returned ${String(response.status)}`);
  }
  return response;
};

/** Calls the credential broker and parses its JSON reply. */
const brokerJson = async (path: string, init: Request): Promise<unknown> => {
  const response = await brokerOk(path, init);
  return response.json();
};

/**
 * How many times a credential broker call is tried before its error is raised.
 * @hime5 ecosystems.runner.attempts
 */
const ATTEMPTS = 4;

/**
 * Number of the initial credential broker call in the retry count.
 * @hime5 ecosystems.runner.first-attempt
 */
const FIRST_ATTEMPT = 1;

/**
 * Step by which the retry count advances after a failed broker call.
 * @hime5 ecosystems.runner.next-attempt
 */
const NEXT = 1;

/** Calls the credential broker for JSON, retrying transient failures a few times. */
export const brokerJsonWithRetry = async (
  path: string,
  init: Request,
  attempt = FIRST_ATTEMPT,
): Promise<unknown> => {
  try {
    return await brokerJson(path, init);
  } catch (error) {
    if (attempt >= ATTEMPTS) {
      throw error;
    }
    return brokerJsonWithRetry(path, init, attempt + NEXT);
  }
};

/** Tells whether a parsed JSON value is an object whose fields can be read. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Reads one field of a parsed JSON object, failing when the value is not an object. */
export const field = (value: unknown, key: string): unknown => {
  if (!isRecord(value)) {
    throw new TypeError(`expected an object with ${key}`);
  }
  return value[key];
};

/** Reads a text field of a parsed JSON object, failing when it is missing or not text. */
export const stringField = (value: unknown, key: string): string => {
  const found = field(value, key);
  if (typeof found !== "string") {
    throw new TypeError(`${key} is not a string`);
  }
  return found;
};

/** Requests a GitHub Actions OIDC token for an audience and masks it in the log. */
export const oidcToken = async (audience: string): Promise<string> => {
  const url = `${env("ACTIONS_ID_TOKEN_REQUEST_URL")}&audience=${audience}`;
  const response = await fetch(url, {
    headers: { authorization: `bearer ${env("ACTIONS_ID_TOKEN_REQUEST_TOKEN")}` },
  });
  if (!response.ok) {
    throw new Error(`the OIDC token request returned ${String(response.status)}`);
  }
  const token = stringField(await response.json(), "value");
  mask(token);
  return token;
};

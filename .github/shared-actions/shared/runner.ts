import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { constants } from "node:http2";
import { setTimeout as delay } from "node:timers/promises";

/** @hime5 ecosystems.runner.max-output-bytes */
const MAX_OUTPUT_BYTES = 268_435_456;

export const optionalEnv = (name: string): string | undefined => {
  const value = process.env[name];
  if (value === undefined || value === "") {
    return undefined;
  }
  return value;
};

export const env = (name: string): string => {
  const value = optionalEnv(name);
  if (value === undefined) {
    throw new Error(`${name} is not set`);
  }
  return value;
};

/** @hime5 ecosystems.runner.run-options */
export interface RunOptions {
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
}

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

export const ghJson = (args: readonly string[], token: string): unknown =>
  JSON.parse(run("gh", ["api", ...args], { env: { GH_TOKEN: token } }));

export const mask = (value: string): void => {
  for (const line of value.split(/\r?\n/u)) {
    if (line !== "") {
      console.log(`::add-mask::${line.replaceAll("%", "%25").replaceAll("\r", "%0D")}`);
    }
  }
};

const entryText = (key: string, value: string): string => {
  if (!value.includes("\n")) {
    return `${key}=${value}\n`;
  }
  const delimiter = `ghadelimiter_${randomUUID()}`;
  return `${key}<<${delimiter}\n${value}\n${delimiter}\n`;
};

export const appendTo = (variable: string, entries: Readonly<Record<string, string>>): void => {
  const lines = Object.entries(entries).map(([key, value]) => entryText(key, value));
  appendFileSync(env(variable), lines.join(""));
};

/** @hime5 ecosystems.runner.request */
export interface Request {
  readonly method?: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

/** @hime5 ecosystems.runner.exit-failure */
export const EXIT_FAILURE = 1;

/** @hime5 ecosystems.runner.http-fetch */
export type HttpFetch = (url: string, init: Request) => Promise<Response>;

/** @hime5 ecosystems.runner.broker-origin */
const BROKER_ORIGIN = "https://credentials.masseater.dev";

const brokerUrlOf = (path: string): string => {
  const resolved = new URL(path, BROKER_ORIGIN);
  if (resolved.origin !== BROKER_ORIGIN) {
    throw new Error(`broker path must stay on ${BROKER_ORIGIN}: ${path}`);
  }
  return resolved.toString();
};

/** @hime5 ecosystems.runner.attempts */
const ATTEMPTS = 4;

/** @hime5 ecosystems.runner.first-attempt */
const FIRST_ATTEMPT = 1;

/** @hime5 ecosystems.runner.step */
const STEP = 1;

/** @hime5 ecosystems.runner.initial-delay-ms */
const INITIAL_DELAY_MS = 1000;

/** @hime5 ecosystems.runner.backoff-factor */
const BACKOFF_FACTOR = 2;

/** @hime5 ecosystems.runner.passing-refusals */
const PASSING_REFUSALS: ReadonlySet<number> = new Set([
  constants.HTTP_STATUS_REQUEST_TIMEOUT,
  constants.HTTP_STATUS_TOO_MANY_REQUESTS,
]);

/** @hime5 ecosystems.runner.retry-options */
export interface RetryOptions {
  readonly initialDelayMs?: number;
  readonly fetch?: HttpFetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** @hime5 ecosystems.runner.json-request */
interface JsonRequest {
  readonly name: string;
  readonly url: string;
  readonly init: Request;
}

/** @hime5 ecosystems.runner.attempt-result */
type AttemptResult =
  | { readonly status: "ok"; readonly body: unknown }
  | { readonly status: "transient"; readonly error: unknown }
  | { readonly status: "fatal"; readonly error: Error };

const defaultSleep = (ms: number): Promise<void> => delay(ms);

/** @hime5 ecosystems.runner.patience */
export interface Patience {
  readonly firstWait: number;
  readonly longestWait: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** @hime5 ecosystems.runner.brief-patience */
export const BRIEFLY: Patience = {
  firstWait: INITIAL_DELAY_MS,
  longestWait: 4000,
};

export const answered = async <Answer>(
  request: () => Answer,
  patience: Patience,
): Promise<Answer> => {
  const { firstWait: wait, longestWait, sleep = defaultSleep } = patience;
  try {
    return request();
  } catch (error) {
    if (wait > longestWait) {
      throw error;
    }
    console.log(`trying again in ${String(wait)} ms: ${String(error)}`);
    await sleep(wait);
    return answered(request, { ...patience, firstWait: wait * BACKOFF_FACTOR });
  }
};

const backoffDelayMs = (attempt: number, initialDelayMs: number): number =>
  initialDelayMs * BACKOFF_FACTOR ** (attempt - FIRST_ATTEMPT);

const isTransient = (status: number): boolean =>
  status >= constants.HTTP_STATUS_INTERNAL_SERVER_ERROR || PASSING_REFUSALS.has(status);

const attemptResultOf = async (name: string, response: Response): Promise<AttemptResult> => {
  if (response.ok) {
    return { status: "ok", body: await response.json() };
  }
  if (response.body !== null) {
    await response.body.cancel();
  }
  const error = new Error(`${name} returned ${String(response.status)}`);
  if (isTransient(response.status)) {
    return { status: "transient", error };
  }
  return { status: "fatal", error };
};

const attemptJson = async (
  { name, url, init }: JsonRequest,
  fetchImpl: HttpFetch,
): Promise<AttemptResult> => {
  try {
    return await attemptResultOf(name, await fetchImpl(url, init));
  } catch (error) {
    return { status: "transient", error };
  }
};

const jsonWithRetry = async (
  request: JsonRequest,
  options: RetryOptions,
  attempt = FIRST_ATTEMPT,
): Promise<unknown> => {
  const result = await attemptJson(request, options.fetch ?? globalThis.fetch);
  if (result.status === "ok") {
    return result.body;
  }
  if (result.status === "fatal" || attempt >= ATTEMPTS) {
    throw result.error;
  }
  const sleep = options.sleep ?? defaultSleep;
  await sleep(backoffDelayMs(attempt, options.initialDelayMs ?? INITIAL_DELAY_MS));
  return jsonWithRetry(request, options, attempt + STEP);
};

export const brokerJsonWithRetry = async (
  path: string,
  init: Request,
  options: RetryOptions = {},
): Promise<unknown> => {
  const name = `${init.method ?? "GET"} ${path}`;
  const answer = await jsonWithRetry({ name, url: brokerUrlOf(path), init }, options);
  return answer;
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const field = (value: unknown, key: string): unknown => {
  if (!isRecord(value)) {
    throw new TypeError(`expected an object with ${key}`);
  }
  return value[key];
};

export const stringField = (value: unknown, key: string): string => {
  const found = field(value, key);
  if (typeof found !== "string") {
    throw new TypeError(`${key} is not a string`);
  }
  return found;
};

/** @hime5 ecosystems.runner.broker-audience */
export const BROKER_AUDIENCE = "masseater-dev-credential-broker";

const oidcEndpointOf = (baseUrl: string, audience: string): string => {
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`unsupported OIDC token URL protocol: ${parsed.protocol}`);
  }
  const encoded = encodeURIComponent(audience);
  if (parsed.search !== "") {
    return `${parsed.toString()}&audience=${encoded}`;
  }
  return `${parsed.toString()}?audience=${encoded}`;
};

export const oidcToken = async (audience: string, options: RetryOptions = {}): Promise<string> => {
  const answer = await jsonWithRetry(
    {
      name: "the OIDC token request",
      url: oidcEndpointOf(env("ACTIONS_ID_TOKEN_REQUEST_URL"), audience),
      init: { headers: { authorization: `bearer ${env("ACTIONS_ID_TOKEN_REQUEST_TOKEN")}` } },
    },
    options,
  );
  const token = stringField(answer, "value");
  mask(token);
  return token;
};

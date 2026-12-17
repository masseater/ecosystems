import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

/** @hime5 ecosystems.runner.max-output-bytes */
const MAX_OUTPUT_BYTES = 268_435_456;

export const env = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is not set`);
  }
  return value;
};

export const optionalEnv = (name: string): string | undefined => {
  const value = process.env[name];
  if (value === undefined || value === "") {
    return undefined;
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
  for (const line of value.split("\n")) {
    if (line !== "") {
      console.log(`::add-mask::${line}`);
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

const brokerOk = async (path: string, init: Request, fetchImpl: HttpFetch): Promise<Response> => {
  const response = await fetchImpl(brokerUrlOf(path), init);
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} returned ${String(response.status)}`);
  }
  return response;
};

const brokerJson = async (path: string, init: Request, fetchImpl: HttpFetch): Promise<unknown> => {
  const response = await brokerOk(path, init, fetchImpl);
  return response.json();
};

/** @hime5 ecosystems.runner.attempts */
const ATTEMPTS = 4;

/** @hime5 ecosystems.runner.first-attempt */
const FIRST_ATTEMPT = 1;

/** @hime5 ecosystems.runner.next-attempt */
const NEXT = 1;

/** @hime5 ecosystems.runner.broker-retry-options */
export interface BrokerRetryOptions {
  readonly attempt?: number;
  readonly fetch?: HttpFetch;
}

export const brokerJsonWithRetry = async (
  path: string,
  init: Request,
  options: BrokerRetryOptions = {},
): Promise<unknown> => {
  const attempt = options.attempt ?? FIRST_ATTEMPT;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  try {
    return await brokerJson(path, init, fetchImpl);
  } catch (error) {
    if (attempt >= ATTEMPTS) {
      throw error;
    }
    return brokerJsonWithRetry(path, init, { attempt: attempt + NEXT, fetch: fetchImpl });
  }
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

/** @hime5 ecosystems.runner.oidc-initial-delay-ms */
const OIDC_INITIAL_DELAY_MS = 1000;

/** @hime5 ecosystems.runner.backoff-factor */
const BACKOFF_FACTOR = 2;

/** @hime5 ecosystems.runner.status-class-divisor */
const STATUS_CLASS_DIVISOR = 100;

/** @hime5 ecosystems.runner.server-error-class */
const SERVER_ERROR_CLASS = 5;

/** @hime5 ecosystems.runner.oidc-token-options */
export interface OidcTokenOptions {
  readonly attempts?: number;
  readonly initialDelayMs?: number;
  readonly fetch?: HttpFetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** @hime5 ecosystems.runner.oidc-target */
interface OidcTarget {
  readonly endpoint: string;
  readonly bearerToken: string;
  readonly attempts: number;
  readonly initialDelayMs: number;
  readonly fetch: HttpFetch;
  readonly sleep: (ms: number) => Promise<void>;
}

/** @hime5 ecosystems.runner.oidc-attempt-result */
type OidcAttemptResult =
  | { readonly status: "ok"; readonly response: Response }
  | { readonly status: "transient"; readonly error: unknown }
  | { readonly status: "fatal"; readonly error: Error };

const isServerError = (status: number): boolean =>
  Math.floor(status / STATUS_CLASS_DIVISOR) === SERVER_ERROR_CLASS;

const backoffDelayMs = (attempt: number, initialDelayMs: number): number =>
  initialDelayMs * BACKOFF_FACTOR ** (attempt - FIRST_ATTEMPT);

const defaultSleep = (ms: number): Promise<void> => delay(ms);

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

const classifyOidcResponse = async (response: Response): Promise<OidcAttemptResult> => {
  if (response.ok) {
    return { status: "ok", response };
  }
  const error = new Error(`the OIDC token request returned ${String(response.status)}`);
  if (isServerError(response.status)) {
    if (response.body !== null) {
      await response.body.cancel();
    }
    return { status: "transient", error };
  }
  return { status: "fatal", error };
};

const tryOidcFetch = async (
  endpoint: string,
  bearerToken: string,
  fetchImpl: HttpFetch,
): Promise<OidcAttemptResult> => {
  try {
    const response = await fetchImpl(endpoint, {
      headers: { authorization: `bearer ${bearerToken}` },
    });
    return await classifyOidcResponse(response);
  } catch (error) {
    return { status: "transient", error };
  }
};

const fetchOidcWithRetry = async (
  target: OidcTarget,
  attempt = FIRST_ATTEMPT,
): Promise<Response> => {
  const outcome = await tryOidcFetch(target.endpoint, target.bearerToken, target.fetch);
  if (outcome.status === "ok") {
    return outcome.response;
  }
  if (outcome.status === "fatal" || attempt >= target.attempts) {
    throw outcome.error;
  }
  await target.sleep(backoffDelayMs(attempt, target.initialDelayMs));
  return fetchOidcWithRetry(target, attempt + NEXT);
};

export const oidcToken = async (
  audience: string,
  options: OidcTokenOptions = {},
): Promise<string> => {
  const response = await fetchOidcWithRetry({
    endpoint: oidcEndpointOf(env("ACTIONS_ID_TOKEN_REQUEST_URL"), audience),
    bearerToken: env("ACTIONS_ID_TOKEN_REQUEST_TOKEN"),
    attempts: options.attempts ?? ATTEMPTS,
    initialDelayMs: options.initialDelayMs ?? OIDC_INITIAL_DELAY_MS,
    fetch: options.fetch ?? globalThis.fetch,
    sleep: options.sleep ?? defaultSleep,
  });
  const token = stringField(await response.json(), "value");
  mask(token);
  return token;
};

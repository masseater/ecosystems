import {
  BROKER_AUDIENCE,
  appendTo,
  brokerJsonWithRetry,
  field,
  isRecord,
  mask,
  oidcToken,
  optionalEnv,
} from "#shared/runner.ts";
import type { Request } from "#shared/runner.ts";

/** @hime5 ecosystems.credentials.fields */
const FIELDS: readonly (readonly [string, string])[] = [
  ["ATP_APP_PASSWORD", "atpAppPassword"],
  ["CLAUDE_CODE_OAUTH_TOKEN", "claudeCodeOauthToken"],
  ["CLOUDFLARE_API_TOKEN", "token"],
  ["CLOUDFLARE_ACCOUNT_ID", "accountId"],
  ["GITHUB_APP_TOKEN", "githubToken"],
];

/** @hime5 ecosystems.credentials.npm-fields */
const NPM_FIELDS: readonly (readonly [string, string])[] = [["NODE_AUTH_TOKEN", "npmToken"]];

/** @hime5 ecosystems.credentials.npm */
const NPM = "npm";

/** @hime5 ecosystems.credentials.separator */
const SEPARATOR = ",";

/** @hime5 ecosystems.credentials.none */
const NONE = 0;

/** @hime5 ecosystems.credentials.secret-name */
const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/u;

/** @hime5 ecosystems.credentials.plan */
export interface CredentialsPlan {
  readonly masked: readonly string[];
  readonly entries: Readonly<Record<string, string>>;
}

/** @hime5 ecosystems.credentials.deps */
export interface CredentialsDeps {
  readonly readOptionalEnv?: (name: string) => string | undefined;
  readonly requestOidcToken?: (audience: string) => Promise<string>;
  readonly requestBroker?: (path: string, init: Request) => Promise<unknown>;
  readonly maskValue?: (value: string) => void;
  readonly writeEnv?: (variable: string, entries: Readonly<Record<string, string>>) => void;
}

const isSecret = (name: string, value: unknown): value is string =>
  typeof value === "string" && value !== "" && SECRET_NAME.test(name);

const secretEntry = ([name, value]: readonly [string, unknown]): readonly (readonly [
  string,
  string,
])[] => {
  if (!isSecret(name, value)) {
    return [];
  }
  return [[name, value]];
};

const hubSecretsOf = (response: unknown): Readonly<Record<string, string>> => {
  const secrets = field(response, "secrets");
  if (!isRecord(secrets)) {
    return {};
  }
  return Object.fromEntries(Object.entries(secrets).flatMap((entry) => secretEntry(entry)));
};

const kindsOf = (only: string | undefined): readonly string[] => {
  if (only === undefined) {
    return [];
  }
  return only
    .split(SEPARATOR)
    .map((kind) => kind.trim())
    .filter((kind) => kind !== "");
};

const queryOf = (kinds: readonly string[]): string => {
  if (kinds.length === NONE) {
    return "";
  }
  return `?only=${kinds.join(SEPARATOR)}`;
};

const fieldsOf = (kinds: readonly string[]): readonly (readonly [string, string])[] => {
  if (kinds.includes(NPM)) {
    return [...FIELDS, ...NPM_FIELDS];
  }
  return FIELDS;
};

const topLevelStrings = (response: unknown): readonly string[] => {
  if (!isRecord(response)) {
    return [];
  }
  return Object.values(response).filter((value): value is string => typeof value === "string");
};

export const credentialsPath = (only?: string): string => `/${queryOf(kindsOf(only))}`;

export const credentialsFrom = (response: unknown, only?: string): CredentialsPlan => {
  const hubSecrets = hubSecretsOf(response);
  const granted = fieldsOf(kindsOf(only)).flatMap(([name, key]) => {
    const value = field(response, key);
    if (typeof value === "string") {
      return [[name, value] as const];
    }
    return [];
  });
  return {
    masked: [...topLevelStrings(response), ...Object.values(hubSecrets)],
    entries: { ...Object.fromEntries(granted), ...hubSecrets },
  };
};

export const runCredentials = async ({
  readOptionalEnv = optionalEnv,
  requestOidcToken = oidcToken,
  requestBroker = brokerJsonWithRetry,
  maskValue = mask,
  writeEnv = appendTo,
}: CredentialsDeps = {}): Promise<void> => {
  const only = readOptionalEnv("ONLY");
  const oidc = await requestOidcToken(BROKER_AUDIENCE);
  const response = await requestBroker(credentialsPath(only), {
    method: "POST",
    headers: { authorization: `Bearer ${oidc}` },
  });
  const plan = credentialsFrom(response, only);
  for (const value of plan.masked) {
    maskValue(value);
  }
  writeEnv("GITHUB_ENV", plan.entries);
};

if (import.meta.main) {
  await runCredentials();
}

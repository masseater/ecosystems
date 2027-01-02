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

/** @hime5 ecosystems.credentials.grant */
interface Grant {
  readonly kind: string;
  readonly key: string;
  readonly name: string;
}

/** @hime5 ecosystems.credentials.grants */
const GRANTS: readonly Grant[] = [
  { kind: "atproto", key: "atpAppPassword", name: "ATP_APP_PASSWORD" },
  { kind: "shared", key: "claudeCodeOauthToken", name: "CLAUDE_CODE_OAUTH_TOKEN" },
  { kind: "cloudflare", key: "token", name: "CLOUDFLARE_API_TOKEN" },
  { kind: "cloudflare", key: "accountId", name: "CLOUDFLARE_ACCOUNT_ID" },
  { kind: "github", key: "githubToken", name: "GITHUB_APP_TOKEN" },
];

/** @hime5 ecosystems.credentials.hub-secrets */
const HUB_SECRETS = "secrets";

/** @hime5 ecosystems.credentials.separator */
const SEPARATOR = ",";

/** @hime5 ecosystems.credentials.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 ecosystems.credentials.secret-name */
const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/u;

/** @hime5 ecosystems.credentials.plan */
export interface CredentialsPlan {
  readonly masked: readonly string[];
  readonly entries: Readonly<Record<string, string>>;
  readonly missing: readonly string[];
}

/** @hime5 ecosystems.credentials.deps */
export interface CredentialsDeps {
  readonly readOptionalEnv?: (name: string) => string | undefined;
  readonly requestOidcToken?: (audience: string) => Promise<string>;
  readonly requestBroker?: (path: string, init: Request) => Promise<unknown>;
  readonly maskValue?: (value: string) => void;
  readonly writeEnv?: (variable: string, entries: Readonly<Record<string, string>>) => void;
}

/** @hime5 ecosystems.credentials.entry */
type Entry = readonly [name: string, value: string];

const isIssued = (value: unknown): value is string => typeof value === "string" && value !== "";

const secretEntry = ([name, value]: readonly [string, unknown]): readonly Entry[] => {
  if (isIssued(value) && SECRET_NAME.test(name)) {
    return [[name, value]];
  }
  return [];
};

const hubSecretsOf = (response: unknown): Readonly<Record<string, string>> => {
  const secrets = field(response, HUB_SECRETS);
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
  if (kinds.length === EMPTY_LENGTH) {
    return "";
  }
  return `?only=${kinds.join(SEPARATOR)}`;
};

const grantedEntry =
  (response: unknown) =>
  ({ key, name }: Grant): readonly Entry[] => {
    const value = field(response, key);
    if (isIssued(value)) {
      return [[name, value]];
    }
    return [];
  };

const isComplete =
  (entries: Readonly<Record<string, string>>, hubSecrets: Readonly<Record<string, string>>) =>
  (kind: string): boolean => {
    if (kind === HUB_SECRETS) {
      return Object.keys(hubSecrets).length > EMPTY_LENGTH;
    }
    const grants = GRANTS.filter((grant) => grant.kind === kind);
    return grants.length > EMPTY_LENGTH && grants.every(({ name }) => name in entries);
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
  const granted = Object.fromEntries(GRANTS.flatMap(grantedEntry(response)));
  const isGranted = isComplete(granted, hubSecrets);
  return {
    masked: [...topLevelStrings(response), ...Object.values(hubSecrets)],
    entries: { ...granted, ...hubSecrets },
    missing: kindsOf(only).filter((kind) => !isGranted(kind)),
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
  if (plan.missing.length > EMPTY_LENGTH) {
    throw new Error(`the credential broker grants this job no ${plan.missing.join(", ")}`);
  }
  writeEnv("GITHUB_ENV", plan.entries);
};

if (import.meta.main) {
  await runCredentials();
}

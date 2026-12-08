import {
  appendTo,
  brokerJsonWithRetry,
  field,
  isRecord,
  mask,
  oidcToken,
  optionalEnv,
} from "../shared/runner.ts";

/** @hime5 ecosystems.credentials.fields */
const FIELDS: Readonly<Record<string, string>> = {
  CLAUDE_CODE_OAUTH_TOKEN: "claudeCodeOauthToken",
  CLOUDFLARE_API_TOKEN: "token",
  CLOUDFLARE_ACCOUNT_ID: "accountId",
  GITHUB_APP_TOKEN: "githubToken",
};

/** @hime5 ecosystems.credentials.npm-fields */
const NPM_FIELDS: Readonly<Record<string, string>> = { NODE_AUTH_TOKEN: "npmToken" };

/** @hime5 ecosystems.credentials.npm */
const NPM = "npm";

/** @hime5 ecosystems.credentials.separator */
const SEPARATOR = ",";

/** @hime5 ecosystems.credentials.none */
const NONE = 0;

/** @hime5 ecosystems.credentials.secret-name */
const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/u;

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
  return only.split(SEPARATOR).map((kind) => kind.trim());
};

const queryOf = (kinds: readonly string[]): string => {
  if (kinds.length === NONE) {
    return "";
  }
  return `?only=${kinds.join(SEPARATOR)}`;
};

const fieldsOf = (kinds: readonly string[]): Readonly<Record<string, string>> => {
  if (kinds.includes(NPM)) {
    return { ...FIELDS, ...NPM_FIELDS };
  }
  return FIELDS;
};

/** @hime5 ecosystems.credentials.kinds */
const kinds = kindsOf(optionalEnv("ONLY"));

/** @hime5 ecosystems.credentials.query */
const query = queryOf(kinds);

/** @hime5 ecosystems.credentials.fields-requested */
const fields = fieldsOf(kinds);

/** @hime5 ecosystems.credentials.oidc */
const oidc = await oidcToken("masseater-dev-credential-broker");

/** @hime5 ecosystems.credentials.response */
const response = await brokerJsonWithRetry(`/${query}`, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});

/** @hime5 ecosystems.credentials.hub-secrets */
const hubSecrets = hubSecretsOf(response);

/** @hime5 ecosystems.credentials.values */
const values = Object.values(response ?? {});
for (const value of values) {
  if (typeof value === "string") {
    mask(value);
  }
}
for (const value of Object.values(hubSecrets)) {
  mask(value);
}

/** @hime5 ecosystems.credentials.granted */
const granted = Object.entries(fields).flatMap(([name, key]) => {
  const value = field(response, key);
  if (typeof value === "string") {
    return [[name, value] as const];
  }
  return [];
});
appendTo("GITHUB_ENV", { ...Object.fromEntries(granted), ...hubSecrets });

import {
  appendTo,
  brokerJsonWithRetry,
  field,
  isRecord,
  mask,
  oidcToken,
  optionalEnv,
} from "../shared/runner.ts";

/**
 * Environment variables the action exports, mapped to the broker response fields holding them.
 * @hime5 ecosystems.credentials.fields
 */
const FIELDS: Readonly<Record<string, string>> = {
  CLAUDE_CODE_OAUTH_TOKEN: "claudeCodeOauthToken",
  CLOUDFLARE_API_TOKEN: "token",
  CLOUDFLARE_ACCOUNT_ID: "accountId",
  GITHUB_APP_TOKEN: "githubToken",
};

/**
 * npm publish token exported only when npm credentials are requested.
 * @hime5 ecosystems.credentials.npm-fields
 */
const NPM_FIELDS: Readonly<Record<string, string>> = { NODE_AUTH_TOKEN: "npmToken" };

/**
 * Credential kind that adds the npm token to the exported fields.
 * @hime5 ecosystems.credentials.npm
 */
const NPM = "npm";

/**
 * Delimiter between kinds in the ONLY input and the broker query.
 * @hime5 ecosystems.credentials.separator
 */
const SEPARATOR = ",";

/**
 * Kind count meaning no restriction was requested.
 * @hime5 ecosystems.credentials.none
 */
const NONE = 0;

/**
 * Shape of a hub secret name that can become an environment variable.
 * @hime5 ecosystems.credentials.secret-name
 */
const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/u;

/** Tells whether a hub entry has a usable name and a non-empty string value. */
const isSecret = (name: string, value: unknown): value is string =>
  typeof value === "string" && value !== "" && SECRET_NAME.test(name);

/** Keeps a hub entry only when it is a usable secret. */
const secretEntry = ([name, value]: readonly [string, unknown]): readonly (readonly [
  string,
  string,
])[] => {
  if (!isSecret(name, value)) {
    return [];
  }
  return [[name, value]];
};

/** Collects the extra secrets the broker returned under its secrets field. */
const hubSecretsOf = (response: unknown): Readonly<Record<string, string>> => {
  const secrets = field(response, "secrets");
  if (!isRecord(secrets)) {
    return {};
  }
  return Object.fromEntries(Object.entries(secrets).flatMap((entry) => secretEntry(entry)));
};

/** Splits the comma-separated ONLY input into credential kinds. */
const kindsOf = (only: string | undefined): readonly string[] => {
  if (only === undefined) {
    return [];
  }
  return only.split(SEPARATOR).map((kind) => kind.trim());
};

/** Builds the broker query string that limits the grant to the requested kinds. */
const queryOf = (kinds: readonly string[]): string => {
  if (kinds.length === NONE) {
    return "";
  }
  return `?only=${kinds.join(SEPARATOR)}`;
};

/** Chooses the fields to export, adding the npm token when npm was requested. */
const fieldsOf = (kinds: readonly string[]): Readonly<Record<string, string>> => {
  if (kinds.includes(NPM)) {
    return { ...FIELDS, ...NPM_FIELDS };
  }
  return FIELDS;
};

/**
 * Credential kinds this run asked for.
 * @hime5 ecosystems.credentials.kinds
 */
const kinds = kindsOf(optionalEnv("ONLY"));

/**
 * Query string sent to the broker for this run.
 * @hime5 ecosystems.credentials.query
 */
const query = queryOf(kinds);

/**
 * Fields this run exports to the job environment.
 * @hime5 ecosystems.credentials.fields-requested
 */
const fields = fieldsOf(kinds);

/**
 * GitHub OIDC token that proves the workflow's identity to the credential broker.
 * @hime5 ecosystems.credentials.oidc
 */
const oidc = await oidcToken("masseater-dev-credential-broker");

/**
 * Credentials the broker granted for this workflow.
 * @hime5 ecosystems.credentials.response
 */
const response = await brokerJsonWithRetry(`/${query}`, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});

/**
 * Extra secrets granted by the broker, exported under their own names.
 * @hime5 ecosystems.credentials.hub-secrets
 */
const hubSecrets = hubSecretsOf(response);

/**
 * Every top-level value of the grant, masked in the log.
 * @hime5 ecosystems.credentials.values
 */
const values = Object.values(response ?? {});
for (const value of values) {
  if (typeof value === "string") {
    mask(value);
  }
}
for (const value of Object.values(hubSecrets)) {
  mask(value);
}

/**
 * Name and value pairs of the requested fields the broker actually returned.
 * @hime5 ecosystems.credentials.granted
 */
const granted = Object.entries(fields).flatMap(([name, key]) => {
  const value = field(response, key);
  if (typeof value === "string") {
    return [[name, value] as const];
  }
  return [];
});
appendTo("GITHUB_ENV", { ...Object.fromEntries(granted), ...hubSecrets });

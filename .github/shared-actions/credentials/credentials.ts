import { appendTo, fetchJsonWithRetry, field, mask, oidcToken } from "../shared/runner.ts";

const BROKER = "https://credentials.masseater.dev/";
const FIELDS: Readonly<Record<string, string>> = {
  CLAUDE_CODE_OAUTH_TOKEN: "claudeCodeOauthToken",
  CLOUDFLARE_API_TOKEN: "token",
  CLOUDFLARE_ACCOUNT_ID: "accountId",
  GITHUB_APP_TOKEN: "githubToken",
};
const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/u;

const hubSecretsOf = (response: unknown): Readonly<Record<string, string>> => {
  const granted: Record<string, string> = {};
  const secrets = field(response, "secrets");
  if (typeof secrets !== "object" || secrets === null) {
    return granted;
  }
  for (const [name, value] of Object.entries(secrets)) {
    if (typeof value === "string" && value !== "" && SECRET_NAME.test(name)) {
      granted[name] = value;
    }
  }
  return granted;
};

const oidc = await oidcToken("masseater-dev-credential-broker");
const response = await fetchJsonWithRetry(BROKER, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
const hubSecrets = hubSecretsOf(response);
const values = Object.values(response ?? {});
for (const value of values) {
  if (typeof value === "string") {
    mask(value);
  }
}
for (const value of Object.values(hubSecrets)) {
  mask(value);
}
const granted = Object.entries(FIELDS).flatMap(([name, key]) => {
  const value = field(response, key);
  if (typeof value === "string") {
    return [[name, value] as const];
  }
  return [];
});
appendTo("GITHUB_ENV", { ...Object.fromEntries(granted), ...hubSecrets });

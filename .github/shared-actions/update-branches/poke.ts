import { fetchJsonWithRetry, oidcToken } from "../shared/runner.ts";

const QUEUE = "https://credentials.masseater.dev/queue/wake";

const oidc = await oidcToken("masseater-dev-credential-broker");
const landed = await fetchJsonWithRetry(QUEUE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(landed));

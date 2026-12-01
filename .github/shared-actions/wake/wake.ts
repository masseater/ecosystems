import { fetchJsonWithRetry, oidcToken } from "../shared/runner.ts";

const WAKE = "https://credentials.masseater.dev/wake/main-red";

const oidc = await oidcToken("masseater-dev-credential-broker");
const woken = await fetchJsonWithRetry(WAKE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(woken));

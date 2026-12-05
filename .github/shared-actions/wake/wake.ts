import { brokerJsonWithRetry, oidcToken } from "../shared/runner.ts";

const WAKE = "/wake/main-red";

const oidc = await oidcToken("masseater-dev-credential-broker");
const woken = await brokerJsonWithRetry(WAKE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(woken));

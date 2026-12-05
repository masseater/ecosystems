import { brokerJsonWithRetry, oidcToken } from "../shared/runner.ts";

const QUEUE = "/queue/wake";

const oidc = await oidcToken("masseater-dev-credential-broker");
const landed = await brokerJsonWithRetry(QUEUE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(landed));

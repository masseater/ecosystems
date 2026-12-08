import { brokerJsonWithRetry, oidcToken } from "../shared/runner.ts";

/** @hime5 ecosystems.poke.queue Credential broker endpoint that wakes the branch update queue. */
const QUEUE = "/queue/wake";

/** @hime5 ecosystems.poke.oidc GitHub Actions OIDC token issued for the credential broker, proving which workflow calls it. */
const oidc = await oidcToken("masseater-dev-credential-broker");

/** @hime5 ecosystems.poke.landed Broker reply to the wake request, printed so the job log shows what the queue did. */
const landed = await brokerJsonWithRetry(QUEUE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(landed));

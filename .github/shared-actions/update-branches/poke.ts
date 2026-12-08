import { brokerJsonWithRetry, oidcToken } from "../shared/runner.ts";

/**
 * Credential broker endpoint that wakes the branch update queue.
 * @hime5 ecosystems.poke.queue
 */
const QUEUE = "/queue/wake";

/**
 * GitHub Actions OIDC token issued for the credential broker, proving which workflow calls it.
 * @hime5 ecosystems.poke.oidc
 */
const oidc = await oidcToken("masseater-dev-credential-broker");

/**
 * Broker reply to the wake request, printed so the job log shows what the queue did.
 * @hime5 ecosystems.poke.landed
 */
const landed = await brokerJsonWithRetry(QUEUE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(landed));

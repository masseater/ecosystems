import { brokerJsonWithRetry, oidcToken } from "../shared/runner.ts";

/** @hime5 ecosystems.poke.queue */
const QUEUE = "/queue/wake";

/** @hime5 ecosystems.poke.oidc */
const oidc = await oidcToken("masseater-dev-credential-broker");

/** @hime5 ecosystems.poke.landed */
const landed = await brokerJsonWithRetry(QUEUE, {
  method: "POST",
  headers: { authorization: `Bearer ${oidc}` },
});
console.log(JSON.stringify(landed));

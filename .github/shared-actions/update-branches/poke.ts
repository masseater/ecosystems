import { BROKER_AUDIENCE, brokerJsonWithRetry, oidcToken } from "#shared/runner.ts";
import type { Request } from "#shared/runner.ts";

/** @hime5 ecosystems.poke.queue */
const QUEUE = "/queue/wake";

/** @hime5 ecosystems.poke.deps */
export interface PokeDeps {
  readonly requestOidcToken?: (audience: string) => Promise<string>;
  readonly requestBroker?: (path: string, init: Request) => Promise<unknown>;
  readonly log?: (line: string) => void;
}

const defaultLog = (line: string): void => {
  console.log(line);
};

export const wakeQueue = async (deps: PokeDeps = {}): Promise<unknown> => {
  const requestOidcToken = deps.requestOidcToken ?? oidcToken;
  const requestBroker = deps.requestBroker ?? brokerJsonWithRetry;
  const log = deps.log ?? defaultLog;
  const oidc = await requestOidcToken(BROKER_AUDIENCE);
  const landed = await requestBroker(QUEUE, {
    method: "POST",
    headers: { authorization: `Bearer ${oidc}` },
  });
  log(JSON.stringify(landed));
  return landed;
};

if (import.meta.main) {
  await wakeQueue();
}

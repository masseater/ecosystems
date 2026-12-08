import { String as Str } from "effect";

/** Base URLs of a GitHub host's REST API and web interface. */
export interface Endpoints {
  readonly api: string;
  readonly web: string;
}

/**
 * Tells whether a host is github.com or GitHub Enterprise Cloud, which serve the API on an api
 * subdomain.
 */
const isStandard = (host: string): boolean =>
  host === "github.com" || Str.endsWith(".ghe.com")(host);

/**
 * Derives the API and web base URLs of a GitHub host, using the /api/v3 path of GitHub Enterprise
 * Server elsewhere.
 */
export const endpointsOf = (hostname: string): Endpoints => {
  const web = `https://${hostname}`;
  if (isStandard(Str.toLowerCase(hostname))) {
    return { api: `https://api.${hostname}`, web };
  }
  return { api: `${web}/api/v3`, web };
};

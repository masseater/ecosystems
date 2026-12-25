import { Array as Arr, Option, Predicate, String as Str } from "effect";

const parseUrl = (url: string): Option.Option<URL> =>
  Option.liftThrowable((raw: string) => new URL(raw))(url);

/** @hime5 mdlct.web-links.github-hosts */
const GITHUB_HOSTS: ReadonlySet<string> = new Set([
  "github.com",
  "raw.githubusercontent.com",
  "gist.github.com",
]);

/** @hime5 mdlct.web-links.wayback-host */
const WAYBACK_HOST = "web.archive.org";

/** @hime5 mdlct.web-links.timestamp-pattern */
const TIMESTAMP_PATTERN = /^\d{14}$/u;

/** @hime5 mdlct.web-links.archive-prefix-segments */
const ARCHIVE_PREFIX_SEGMENTS = 3;

/** @internal */
export const isWebUrl = (url: string): boolean =>
  Option.exists(
    parseUrl(url),
    (parsed) => parsed.protocol === "http:" || parsed.protocol === "https:",
  );

/** @internal */
export const isGithubUrl = (url: string): boolean =>
  Option.exists(
    parseUrl(url),
    (parsed) => parsed.protocol === "https:" && GITHUB_HOSTS.has(parsed.hostname),
  );

/** @internal */
export const isArchivedUrl = (url: string): boolean =>
  Option.exists(parseUrl(url), (parsed) => {
    if (parsed.protocol !== "https:" || parsed.hostname !== WAYBACK_HOST) {
      return false;
    }
    const [, web, timestamp, ...rest] = Str.split(parsed.pathname, "/");
    if (web !== "web" || Predicate.isUndefined(timestamp) || !TIMESTAMP_PATTERN.test(timestamp)) {
      return false;
    }
    const target = Str.toLowerCase(Arr.join(rest, "/"));
    return (
      Str.split(parsed.pathname, "/").length > ARCHIVE_PREFIX_SEGMENTS &&
      (Str.startsWith("http://")(target) || Str.startsWith("https://")(target))
    );
  });

/** @internal */
export const needsArchive = (url: string): boolean =>
  isWebUrl(url) && !isGithubUrl(url) && !isArchivedUrl(url);

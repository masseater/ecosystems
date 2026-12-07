import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import { Base64 } from "effect/encoding";

import { ASSET_CACHE_CONTROL, SECURITY_HEADERS } from "#/policy/index.ts";

/**
 * Extra response headers a static site sends for one page path, written as a rule of the _headers
 * file.
 */
export type PageHeaders = Readonly<{ path: string; headers: Readonly<Record<string, string>> }>;

/**
 * Hashes of the inline scripts in one HTML page, used to allow them in its Content-Security-Policy.
 */
export type PageHashes = Readonly<{ page: string; hashes: readonly string[] }>;

/**
 * Turns inline element bodies into UTF-8 bytes before hashing them.
 * @hime5 workers-otel.static.utf8-encoder
 */
const encoder = new TextEncoder();

/**
 * Matches an index.html file name, which the site serves at its directory path.
 * @hime5 workers-otel.static.index-page
 */
const INDEX_PAGE = /(?<=^|\/)index\.html$/u;

/**
 * Matches the .html ending that the served page path leaves out.
 * @hime5 workers-otel.static.html-extension
 */
const HTML_EXTENSION = /\.html$/u;

/**
 * Captures the attributes and body of each script element in a page.
 * @hime5 workers-otel.static.inline-script
 */
const INLINE_SCRIPT = /<script(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/script>/gu;

/**
 * Captures the attributes and body of each style element in a page.
 * @hime5 workers-otel.static.inline-style
 */
const INLINE_STYLE = /<style(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/style>/gu;

/**
 * Detects a script that loads its code from a URL, whose body needs no hash.
 * @hime5 workers-otel.static.external-script
 */
const EXTERNAL = /\ssrc=/u;

/**
 * Reads the declared type attribute of a script element.
 * @hime5 workers-otel.static.script-type
 */
const SCRIPT_TYPE = /\stype=["']?(?<type>[^"'\s>]+)/u;

/**
 * Script types the browser runs, so only their bodies need a hash in the policy; data blocks are
 * left out.
 * @hime5 workers-otel.static.executed-script-types
 */
const EXECUTED_TYPES: ReadonlySet<string> = new Set([
  "module",
  "importmap",
  "text/javascript",
  "application/javascript",
]);

/**
 * Most rules Cloudflare accepts in one _headers file.
 * @hime5 workers-otel.static.max-header-rules
 */
const MAX_RULES = 100;

/**
 * Longest line Cloudflare keeps in a _headers file; a longer line is dropped and its header never
 * sent.
 * @hime5 workers-otel.static.max-header-line-length
 */
const MAX_LINE_LENGTH = 2000;

/**
 * Offset where the excerpt of an overlong _headers line starts in the error message.
 * @hime5 workers-otel.static.preview-start
 */
const PREVIEW_START = 0;

/**
 * Characters of an overlong _headers line quoted in the error message.
 * @hime5 workers-otel.static.preview-length
 */
const PREVIEW_LENGTH = 60;

/** Writes headers as the indented name and value lines of a _headers rule. */
export const headerLines = (headers: Readonly<Record<string, string>>): readonly string[] =>
  pipe(
    Rec.toEntries(headers),
    Arr.map(([name, value]) => `  ${name}: ${value}`),
  );

/**
 * Writes lines that remove headers set by a broader rule, so a page rule replaces them instead of
 * adding duplicates.
 */
const detachLines = (headers: Readonly<Record<string, string>>): readonly string[] =>
  pipe(
    Rec.keys(headers),
    Arr.map((name) => `  ! ${name}`),
  );

/** Builds the _headers rule for one page, first detaching and then setting its own headers. */
const pageRule = ({ path, headers }: PageHeaders): readonly string[] => [
  path,
  ...detachLines(headers),
  ...headerLines(headers),
];

/** Builds a _headers rule that lets browsers cache a hashed asset path forever. */
const immutableRule = (path: string): readonly string[] => [
  path,
  `  Cache-Control: ${ASSET_CACHE_CONTROL}`,
];

/**
 * Joins rules into _headers text, failing when Cloudflare's rule count or line length limits would
 * silently drop headers.
 */
export const renderHeadersFile = (rules: readonly (readonly string[])[]): string => {
  if (rules.length > MAX_RULES) {
    throw new RangeError(`_headers は ${MAX_RULES} 個までのルールしか持てない: ${rules.length}`);
  }
  const lines = Arr.flatten(rules);
  const overlong = Arr.findFirst(lines, (line) => line.length > MAX_LINE_LENGTH);
  if (Option.isSome(overlong)) {
    const { value } = overlong;
    const preview = Str.slice(PREVIEW_START, PREVIEW_LENGTH)(value);
    throw new RangeError(
      `_headers は 1 行 ${MAX_LINE_LENGTH} 文字までしか持てない（超えた行は Cloudflare に捨てられ、ヘッダーが付かない）: ${preview}… ${value.length} 文字`,
    );
  }
  return pipe(lines, Arr.append(""), Arr.join("\n"));
};

/**
 * Builds a static site's whole _headers file: security headers for every path, per-page rules and
 * immutable caching for asset paths.
 */
export const headersFileFor =
  (immutablePaths: readonly string[]) =>
  ({
    documentHeaders,
    pages,
  }: Readonly<{
    documentHeaders: Readonly<Record<string, string>>;
    pages: readonly PageHeaders[];
  }>): string => {
    const rules = [
      ["/*", ...headerLines(SECURITY_HEADERS), ...headerLines(documentHeaders)],
      ...pipe(pages, Arr.map(pageRule)),
      ...pipe(immutablePaths, Arr.map(immutableRule)),
    ];
    return renderHeadersFile(rules);
  };

/**
 * Computes the CSP sha256 source expression that allows an inline element with exactly that body.
 */
export const sourceHash = (body: string): Effect.Effect<string> =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", encoder.encode(body))).pipe(
    Effect.map((digest) => `'sha256-${Base64.encode(new Uint8Array(digest))}'`),
  );

/** Attributes and body of an inline script or style element found in a page. */
type Inline = Readonly<{ attributes: string; body: string }>;

/** Reads a named capture group of a regex match, empty when it did not take part. */
const groupOf = (groups: Readonly<Record<string, string>> | undefined, name: string): string =>
  pipe(
    Option.fromNullishOr(groups),
    Option.flatMap(Rec.get(name)),
    Option.getOrElse(() => ""),
  );

/** Lists every element of one kind written inline in a page. */
const inlineElements =
  (pattern: RegExp) =>
  (html: string): readonly Inline[] =>
    pipe(
      html,
      Str.matchAll(pattern),
      Arr.fromIterable,
      Arr.map(({ groups }) => ({
        attributes: groupOf(groups, "attributes"),
        body: groupOf(groups, "body"),
      })),
    );

/**
 * Tells whether an inline script is code the browser runs, rather than an external load or a data
 * block.
 */
const isExecutedScript = ({ attributes }: Inline): boolean =>
  !EXTERNAL.test(attributes) &&
  pipe(
    Str.match(SCRIPT_TYPE)(attributes),
    Option.match({
      onNone: () => true,
      onSome: ({ groups }) => EXECUTED_TYPES.has(Str.toLowerCase(groupOf(groups, "type"))),
    }),
  );

/**
 * Builds a function that hashes the bodies of the matching inline elements of a page that pass a
 * filter.
 */
const inlineHashes =
  (pattern: RegExp, keep: (inline: Inline) => boolean) =>
  (html: string): Effect.Effect<readonly string[]> =>
    pipe(
      inlineElements(pattern)(html),
      Arr.filter(keep),
      Arr.map(({ body }) => body),
      Arr.dedupe,
      (items) => Effect.forEach(items, sourceHash, { concurrency: 1 }),
    );

/** Hashes every inline script a page runs, for its script-src policy. */
export const inlineScriptHashes = inlineHashes(INLINE_SCRIPT, isExecutedScript);

/** Hashes every inline style element of a page, for its style-src policy. */
export const inlineStyleHashes = inlineHashes(INLINE_STYLE, () => true);

/** Turns a built HTML file path into the URL path the site serves it at. */
export const pageSlug = (page: string): string =>
  pipe(page, Str.replace(INDEX_PAGE, ""), Str.replace(HTML_EXTENSION, ""));

/** Reads every HTML page of a build and collects the hashes of its inline scripts. */
export const pageHashes = <Failure, Requirements>({
  entries,
  read,
}: Readonly<{
  entries: readonly string[];
  read: (page: string) => Effect.Effect<string, Failure, Requirements>;
}>): Effect.Effect<readonly PageHashes[], Failure, Requirements> =>
  pipe(entries, Arr.filter(Str.endsWith(".html")), (items) =>
    Effect.forEach(
      items,
      (page) =>
        read(page).pipe(
          Effect.flatMap(inlineScriptHashes),
          Effect.map((hashes): PageHashes => ({ page, hashes })),
        ),
      { concurrency: 1 },
    ),
  );

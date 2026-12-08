import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import { Base64 } from "effect/encoding";

import { ASSET_CACHE_CONTROL, SECURITY_HEADERS } from "#/policy/index.ts";

export type PageHeaders = Readonly<{ path: string; headers: Readonly<Record<string, string>> }>;

export type PageHashes = Readonly<{ page: string; hashes: readonly string[] }>;

/** @hime5 workers-otel.static.utf8-encoder Turns inline element bodies into UTF-8 bytes before hashing them. */
const encoder = new TextEncoder();

/** @hime5 workers-otel.static.index-page Matches an index.html file name, which the site serves at its directory path. */
const INDEX_PAGE = /(?<=^|\/)index\.html$/u;

/** @hime5 workers-otel.static.html-extension Matches the .html ending that the served page path leaves out. */
const HTML_EXTENSION = /\.html$/u;

/** @hime5 workers-otel.static.inline-script Captures the attributes and body of each script element in a page. */
const INLINE_SCRIPT = /<script(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/script>/gu;

/** @hime5 workers-otel.static.inline-style Captures the attributes and body of each style element in a page. */
const INLINE_STYLE = /<style(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/style>/gu;

/** @hime5 workers-otel.static.external-script Detects a script that loads its code from a URL, whose body needs no hash. */
const EXTERNAL = /\ssrc=/u;

/** @hime5 workers-otel.static.script-type Reads the declared type attribute of a script element. */
const SCRIPT_TYPE = /\stype=["']?(?<type>[^"'\s>]+)/u;

/** @hime5 workers-otel.static.executed-script-types Script types the browser runs, so only their bodies need a hash in the policy; data blocks are left out. */
const EXECUTED_TYPES: ReadonlySet<string> = new Set([
  "module",
  "importmap",
  "text/javascript",
  "application/javascript",
]);

/** @hime5 workers-otel.static.max-header-rules Most rules Cloudflare accepts in one _headers file. */
const MAX_RULES = 100;

/** @hime5 workers-otel.static.max-header-line-length Longest line Cloudflare keeps in a _headers file; a longer line is dropped and its header never sent. */
const MAX_LINE_LENGTH = 2000;

/** @hime5 workers-otel.static.preview-start Offset where the excerpt of an overlong _headers line starts in the error message. */
const PREVIEW_START = 0;

/** @hime5 workers-otel.static.preview-length Characters of an overlong _headers line quoted in the error message. */
const PREVIEW_LENGTH = 60;

export const headerLines = (headers: Readonly<Record<string, string>>): readonly string[] =>
  pipe(
    Rec.toEntries(headers),
    Arr.map(([name, value]) => `  ${name}: ${value}`),
  );

const detachLines = (headers: Readonly<Record<string, string>>): readonly string[] =>
  pipe(
    Rec.keys(headers),
    Arr.map((name) => `  ! ${name}`),
  );

const pageRule = ({ path, headers }: PageHeaders): readonly string[] => [
  path,
  ...detachLines(headers),
  ...headerLines(headers),
];

const immutableRule = (path: string): readonly string[] => [
  path,
  `  Cache-Control: ${ASSET_CACHE_CONTROL}`,
];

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

export const sourceHash = (body: string): Effect.Effect<string> =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", encoder.encode(body))).pipe(
    Effect.map((digest) => `'sha256-${Base64.encode(new Uint8Array(digest))}'`),
  );

type Inline = Readonly<{ attributes: string; body: string }>;

const groupOf = (groups: Readonly<Record<string, string>> | undefined, name: string): string =>
  pipe(
    Option.fromNullishOr(groups),
    Option.flatMap(Rec.get(name)),
    Option.getOrElse(() => ""),
  );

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

const isExecutedScript = ({ attributes }: Inline): boolean =>
  !EXTERNAL.test(attributes) &&
  pipe(
    Str.match(SCRIPT_TYPE)(attributes),
    Option.match({
      onNone: () => true,
      onSome: ({ groups }) => EXECUTED_TYPES.has(Str.toLowerCase(groupOf(groups, "type"))),
    }),
  );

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

export const inlineScriptHashes = inlineHashes(INLINE_SCRIPT, isExecutedScript);

export const inlineStyleHashes = inlineHashes(INLINE_STYLE, () => true);

export const pageSlug = (page: string): string =>
  pipe(page, Str.replace(INDEX_PAGE, ""), Str.replace(HTML_EXTENSION, ""));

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

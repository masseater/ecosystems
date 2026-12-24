import {
  Array as Arr,
  Effect,
  Option,
  Predicate,
  Record as Rec,
  Result,
  String as Str,
  pipe,
} from "effect";
import { Base64 } from "effect/encoding";
import { parse } from "parse5";

import { ASSET_CACHE_CONTROL, SECURITY_HEADERS } from "#/policy/index.ts";

/** @hime5 workers-otel.static.page-headers */
export type PageHeaders = Readonly<{ path: string; headers: Readonly<Record<string, string>> }>;

/** @hime5 workers-otel.static.page-hashes */
export type PageHashes = Readonly<{ page: string; hashes: readonly string[] }>;

/** @hime5 workers-otel.static.utf8-encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.static.index-page */
const INDEX_PAGE = "index.html";

/** @hime5 workers-otel.static.html-extension */
const HTML_EXTENSION = ".html";

/** @hime5 workers-otel.static.inline-script */
const SCRIPT_TAG = "script";

/** @hime5 workers-otel.static.inline-style */
const STYLE_TAG = "style";

/** @hime5 workers-otel.static.external-script */
const SRC_ATTRIBUTE = "src";

/** @hime5 workers-otel.static.script-type */
const TYPE_ATTRIBUTE = "type";

/** @hime5 workers-otel.static.checked-script-types */
const CHECKED_TYPES: ReadonlySet<string> = new Set([
  "",
  "module",
  "importmap",
  "speculationrules",
  "application/ecmascript",
  "application/javascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript",
]);

/** @hime5 workers-otel.static.max-header-rules */
const MAX_RULES = 100;

/** @hime5 workers-otel.static.max-header-line-length */
const MAX_LINE_LENGTH = 2000;

/** @hime5 workers-otel.static.preview-start */
const PREVIEW_START = 0;

/** @hime5 workers-otel.static.preview-length */
const PREVIEW_LENGTH = 60;

export const headerLines = (headers: Readonly<Record<string, string>>): readonly string[] =>
  pipe(
    Rec.toEntries(headers),
    Arr.map(([name, value]) => `  ${name}: ${value}`),
  );

/** @internal */
export const detachLines = (headers: Readonly<Record<string, string>>): readonly string[] =>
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

/** @hime5 workers-otel.static.inline */
type Inline = Readonly<{
  attrs: readonly Readonly<{ name: string; value: string }>[];
  body: string;
}>;

/** @hime5 workers-otel.static.parse-node */
interface ParseNode {
  readonly nodeName: string;
  readonly tagName?: string;
  readonly value?: string;
  readonly attrs?: readonly Readonly<{ name: string; value: string }>[];
  readonly childNodes?: readonly ParseNode[];
  readonly content?: ParseNode;
}

const textOf = (child: ParseNode): Result.Result<string, void> => {
  if (child.nodeName === "#text" && Predicate.isNotUndefined(child.value)) {
    return Result.succeed(child.value);
  }
  return Result.failVoid;
};

const textContent = (node: ParseNode): string =>
  pipe(node.childNodes ?? [], Arr.filterMap(textOf), Arr.join(""));

const collectElements = (node: ParseNode, tagName: string): readonly Inline[] => {
  const children = pipe(
    [...(node.childNodes ?? []), ...Arr.fromNullishOr(node.content)],
    Arr.flatMap((child) => collectElements(child, tagName)),
  );
  if (node.tagName === tagName) {
    return [{ attrs: node.attrs ?? [], body: textContent(node) }, ...children];
  }
  return children;
};

const inlineElements =
  (tagName: string) =>
  (html: string): readonly Inline[] =>
    collectElements(parse(html, { scriptingEnabled: false }), tagName);

const isCheckedScript = ({ attrs }: Inline): boolean =>
  !pipe(
    attrs,
    Arr.some((attr) => attr.name === SRC_ATTRIBUTE),
  ) &&
  pipe(
    attrs,
    Arr.findFirst((attr) => attr.name === TYPE_ATTRIBUTE),
    Option.match({
      onNone: () => true,
      onSome: (attr) => CHECKED_TYPES.has(Str.toLowerCase(Str.trim(attr.value))),
    }),
  );

const inlineHashes =
  (tagName: string, keep: (inline: Inline) => boolean) =>
  (html: string): Effect.Effect<readonly string[]> =>
    pipe(
      inlineElements(tagName)(html),
      Arr.filter(keep),
      Arr.map(({ body }) => body),
      Arr.dedupe,
      (items) => Effect.forEach(items, sourceHash, { concurrency: 1 }),
    );

export const inlineScriptHashes = inlineHashes(SCRIPT_TAG, isCheckedScript);

export const inlineStyleHashes = inlineHashes(STYLE_TAG, () => true);

const stripIndexPage = (page: string): string => {
  if (page === INDEX_PAGE || Str.endsWith(`/${INDEX_PAGE}`)(page)) {
    return Str.slice(PREVIEW_START, page.length - INDEX_PAGE.length)(page);
  }
  return page;
};

export const pageSlug = (page: string): string => {
  const withoutIndex = stripIndexPage(page);
  if (Str.endsWith(HTML_EXTENSION)(withoutIndex)) {
    return Str.slice(PREVIEW_START, withoutIndex.length - HTML_EXTENSION.length)(withoutIndex);
  }
  return withoutIndex;
};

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

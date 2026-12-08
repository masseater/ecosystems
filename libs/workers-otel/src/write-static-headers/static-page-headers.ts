import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { HtmlTagDescriptor, Plugin, Rolldown } from "vite-plus";

import {
  ASSET_CACHE_CONTROL,
  SECURITY_HEADERS_CREDENTIALLESS,
  contentSecurityPolicy,
} from "#/policy/index.ts";
import {
  headerLines,
  inlineStyleHashes,
  renderHeadersFile,
} from "#/write-static-headers/static.ts";

/**
 * Name of the Cloudflare static assets file that sets response headers per path.
 * @hime5 workers-otel.static-page-headers.headers-file
 */
const HEADERS_FILE = "_headers";

/**
 * Matches a built page's index.html and captures the page directory, empty for the root page.
 * @hime5 workers-otel.static-page-headers.page-html
 */
const PAGE_HTML = /^(?:(?<page>.+)\/)?index\.html$/u;

/**
 * Settings for the headers file: the assets directory, the home page, script and connect sources,
 * permissions policies per page and tags added to each page head.
 */
export type StaticPageHeadersOptions = Readonly<{
  assetsDir: string;
  home?: string;
  scriptSources: Readonly<Record<string, readonly string[]>>;
  connectSources?: readonly string[];
  permissions: Readonly<Record<string, string>>;
  headTags: readonly HtmlTagDescriptor[];
}>;

/**
 * A page path with the hashes of its inline styles, which its content security policy must allow.
 */
type PageStyles = Readonly<{ page: string; hashes: readonly string[] }>;

/** Built HTML asset with its output path and markup. */
export type HtmlFile = Readonly<{ fileName: string; html: string }>;

/**
 * Script sources allowed for a page, gathered from every scope that is the page or one of its
 * ancestors.
 */
const scriptSourcesOf =
  (scriptSources: StaticPageHeadersOptions["scriptSources"]) =>
  (page: string): readonly string[] =>
    pipe(
      Rec.toEntries(scriptSources),
      Arr.filter(([scope]) => page === scope || Str.startsWith(`${scope}/`)(page)),
      Arr.flatMap(([, sources]) => sources),
    );

/** Path pattern served by the home page, the root when no home directory is set. */
const homePattern = (home: string): string =>
  pipe([home], Arr.filter(Str.isNonEmpty), Arr.prepend(""), Arr.append(""), Arr.join("/"));

/** Path pattern a page's header rule applies to, using the home pattern for the home page. */
const pagePattern =
  (home: string) =>
  (page: string): string =>
    Option.match(
      Option.liftPredicate(page, (name) => name !== home),
      {
        onNone: () => homePattern(home),
        onSome: (name) => `/${name}/*`,
      },
    );

/** Security headers for a page, adding its Permissions-Policy when one is configured. */
const headersOf =
  (permissions: StaticPageHeadersOptions["permissions"]) =>
  (page: string): Readonly<Record<string, string>> =>
    Option.match(Rec.get(permissions, page), {
      onNone: () => SECURITY_HEADERS_CREDENTIALLESS,
      onSome: (policy) => ({ ...SECURITY_HEADERS_CREDENTIALLESS, "Permissions-Policy": policy }),
    });

/**
 * Header rule lines for one page, including a content security policy built from its scripts and
 * inline style hashes.
 */
const pageRule =
  ({ home = "", ...options }: StaticPageHeadersOptions) =>
  ({ page, hashes }: PageStyles): readonly string[] => [
    pagePattern(home)(page),
    ...headerLines(headersOf(options.permissions)(page)),
    `  Content-Security-Policy: ${contentSecurityPolicy({
      script: scriptSourcesOf(options.scriptSources)(page),
      style: hashes,
      image: ["blob:"],
      connect: options.connectSources ?? [],
      styleAttr: true,
    })}`,
  ];

/** Header rule for built assets that adds long-lived caching to the security headers. */
const assetsRule = (assetsDir: string): readonly string[] => [
  `/${assetsDir}/*`,
  ...headerLines(SECURITY_HEADERS_CREDENTIALLESS),
  `  Cache-Control: ${ASSET_CACHE_CONTROL}`,
];

/** Renders the whole headers file from the rule of every page plus the assets rule. */
const headersFile = (options: StaticPageHeadersOptions, pages: readonly PageStyles[]): string => {
  const rules = pipe(pages, Arr.map(pageRule(options)));
  return renderHeadersFile([...rules, assetsRule(options.assetsDir)]);
};

/** Page path of an output file when it is a page's index.html. */
const pageOf = (fileName: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(PAGE_HTML.exec(fileName)),
    Option.map(({ groups }) =>
      pipe(
        Option.fromNullishOr(groups),
        Option.flatMap(Rec.get("page")),
        Option.flatMap(Option.fromNullishOr),
        Option.getOrElse(() => ""),
      ),
    ),
  );

/** Hashes the inline styles of a built page, skipping files that are not pages. */
const pageStyles = ({ fileName, html }: HtmlFile): Option.Option<Effect.Effect<PageStyles>> =>
  pipe(
    pageOf(fileName),
    Option.map((page) =>
      pipe(
        inlineStyleHashes(html),
        Effect.map((hashes) => ({ page, hashes })),
      ),
    ),
  );

/** Builds the headers file contents from the HTML files of a bundle. */
export const bundleHeaders =
  (options: StaticPageHeadersOptions) =>
  (files: readonly HtmlFile[]): Effect.Effect<string> =>
    pipe(
      files,
      Arr.flatMap((file) => Option.toArray(pageStyles(file))),
      (styles) => Effect.all(styles, { concurrency: 1 }),
      Effect.map((pages) => headersFile(options, pages)),
    );

/**
 * Vite plugin that adds the configured head tags and emits a headers file giving every static page
 * its security headers and content security policy.
 */
export const staticPageHeaders = (options: StaticPageHeadersOptions): Plugin => ({
  name: "static-page-headers",
  apply: "build",
  transformIndexHtml: () => [...options.headTags],
  generateBundle: {
    order: "post",
    handler(_options, bundle): Promise<void> {
      const files = pipe(
        Rec.values(bundle),
        Arr.filter((output): output is Rolldown.OutputAsset => output.type === "asset"),
        Arr.flatMap(({ fileName, source }) =>
          pipe(
            Option.liftPredicate(source, Str.isString),
            Option.map((html) => ({ fileName, html })),
            Option.toArray,
          ),
        ),
      );
      return Effect.runPromise(
        bundleHeaders(options)(files).pipe(
          Effect.flatMap((source) =>
            Effect.sync(() => this.emitFile({ type: "asset", fileName: HEADERS_FILE, source })),
          ),
          Effect.asVoid,
        ),
      );
    },
  },
});

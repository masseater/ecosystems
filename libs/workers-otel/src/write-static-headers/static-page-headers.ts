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

/** @hime5 workers-otel.static-page-headers.headers-file */
const HEADERS_FILE = "_headers";

/** @hime5 workers-otel.static-page-headers.page-html */
const INDEX_HTML = "index.html";

/** @hime5 workers-otel.static-page-headers.start */
const ZERO = 0;

/** @hime5 workers-otel.static-page-headers.static-page-headers-options */
export type StaticPageHeadersOptions = Readonly<{
  assetsDir: string;
  home?: string;
  scriptSources: Readonly<Record<string, readonly string[]>>;
  connectSources?: readonly string[];
  permissions: Readonly<Record<string, string>>;
  headTags: readonly HtmlTagDescriptor[];
}>;

/** @hime5 workers-otel.static-page-headers.page-styles */
type PageStyles = Readonly<{ page: string; hashes: readonly string[] }>;

/** @hime5 workers-otel.static-page-headers.html-file */
export type HtmlFile = Readonly<{ fileName: string; html: string }>;

const scriptSourcesOf =
  (scriptSources: StaticPageHeadersOptions["scriptSources"]) =>
  (page: string): readonly string[] =>
    pipe(
      Rec.toEntries(scriptSources),
      Arr.filter(([scope]) => page === scope || Str.startsWith(`${scope}/`)(page)),
      Arr.flatMap(([, sources]) => sources),
    );

const homePattern = (home: string): string =>
  pipe([home], Arr.filter(Str.isNonEmpty), Arr.prepend(""), Arr.append(""), Arr.join("/"));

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

const headersOf =
  (permissions: StaticPageHeadersOptions["permissions"]) =>
  (page: string): Readonly<Record<string, string>> =>
    Option.match(Rec.get(permissions, page), {
      onNone: () => SECURITY_HEADERS_CREDENTIALLESS,
      onSome: (policy) => ({ ...SECURITY_HEADERS_CREDENTIALLESS, "Permissions-Policy": policy }),
    });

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

const assetsRule = (assetsDir: string): readonly string[] => [
  `/${assetsDir}/*`,
  ...headerLines(SECURITY_HEADERS_CREDENTIALLESS),
  `  Cache-Control: ${ASSET_CACHE_CONTROL}`,
];

const headersFile = (options: StaticPageHeadersOptions, pages: readonly PageStyles[]): string => {
  const rules = pipe(pages, Arr.map(pageRule(options)));
  return renderHeadersFile([...rules, assetsRule(options.assetsDir)]);
};

const pageOf = (fileName: string): Option.Option<string> => {
  if (fileName === INDEX_HTML) {
    return Option.some("");
  }
  const suffix = `/${INDEX_HTML}`;
  if (Str.endsWith(suffix)(fileName)) {
    return Option.some(Str.slice(ZERO, fileName.length - suffix.length)(fileName));
  }
  return Option.none();
};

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

export const bundleHeaders =
  (options: StaticPageHeadersOptions) =>
  (files: readonly HtmlFile[]): Effect.Effect<string> =>
    pipe(
      files,
      Arr.flatMap((file) => Option.toArray(pageStyles(file))),
      (styles) => Effect.all(styles, { concurrency: 1 }),
      Effect.map((pages) => headersFile(options, pages)),
    );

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

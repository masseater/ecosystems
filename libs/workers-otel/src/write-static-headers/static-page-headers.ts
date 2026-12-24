import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str, pipe } from "effect";
import type { HtmlTagDescriptor, Plugin, Rolldown } from "vite-plus";

import {
  ASSET_CACHE_CONTROL,
  SECURITY_HEADERS_CREDENTIALLESS,
  contentSecurityPolicy,
} from "#/policy/index.ts";
import {
  detachLines,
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

const isExactPage =
  (home: string) =>
  (page: string): boolean =>
    page === home || Str.isEmpty(page);

const pagePattern =
  (home: string) =>
  (page: string): string => {
    if (isExactPage(home)(page)) {
      return homePattern(page);
    }
    return `/${page}/*`;
  };

const headersOf =
  (permissions: StaticPageHeadersOptions["permissions"]) =>
  (page: string): Readonly<Record<string, string>> =>
    Option.match(Rec.get(permissions, page), {
      onNone: () => SECURITY_HEADERS_CREDENTIALLESS,
      onSome: (policy) => ({ ...SECURITY_HEADERS_CREDENTIALLESS, "Permissions-Policy": policy }),
    });

/** @hime5 workers-otel.static-page-headers.rule */
interface Rule {
  readonly directory: string;
  readonly pattern: string;
  readonly headers: Readonly<Record<string, string>>;
}

const pageRule =
  ({ home = "", ...options }: StaticPageHeadersOptions) =>
  ({ page, hashes }: PageStyles): Rule => ({
    directory: page,
    pattern: pagePattern(home)(page),
    headers: {
      ...headersOf(options.permissions)(page),
      "Content-Security-Policy": contentSecurityPolicy({
        script: scriptSourcesOf(options.scriptSources)(page),
        style: hashes,
        image: ["blob:"],
        connect: options.connectSources ?? [],
        styleAttr: true,
      }),
    },
  });

const assetsRule = (assetsDir: string): Rule => ({
  directory: assetsDir,
  pattern: `/${assetsDir}/*`,
  headers: { ...SECURITY_HEADERS_CREDENTIALLESS, "Cache-Control": ASSET_CACHE_CONTROL },
});

const inheritedLines =
  (above: readonly PageStyles[], home: string) =>
  ({ directory, headers }: Rule): readonly string[] => {
    const inherits = pipe(
      above,
      Arr.some(({ page }) => !isExactPage(home)(page) && Str.startsWith(`${page}/`)(directory)),
    );
    if (inherits) {
      return detachLines(headers);
    }
    return [];
  };

const headersFile = (options: StaticPageHeadersOptions, pages: readonly PageStyles[]): string => {
  const inherited = inheritedLines(pages, options.home ?? "");
  const outerFirst = pipe(pages, Arr.sortBy(Order.mapInput(Order.String, ({ page }) => page)));
  const rules = [...pipe(outerFirst, Arr.map(pageRule(options))), assetsRule(options.assetsDir)];
  return renderHeadersFile(
    pipe(
      rules,
      Arr.map((rule) => [rule.pattern, ...inherited(rule), ...headerLines(rule.headers)]),
    ),
  );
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

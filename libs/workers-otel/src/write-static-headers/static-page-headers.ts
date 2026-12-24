import { baseName, parent, withoutExtension } from "@r_masseater/quinvaro";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { HtmlTagDescriptor, Plugin, Rolldown } from "vite-plus";

import {
  ASSET_CACHE_CONTROL,
  SECURITY_HEADERS_CREDENTIALLESS,
  contentSecurityPolicy,
} from "#/policy/index.ts";
import { pageRules } from "#/write-static-headers/page-rules.ts";
import type { Page, PageRule } from "#/write-static-headers/page-rules.ts";
import {
  detachLines,
  headerLines,
  inlineScriptHashes,
  inlineStyleHashes,
  renderHeadersFile,
} from "#/write-static-headers/static.ts";

/** @hime5 workers-otel.static-page-headers.headers-file */
const HEADERS_FILE = "_headers";

/** @hime5 workers-otel.static-page-headers.page-html */
const INDEX_HTML = "index.html";

/** @hime5 workers-otel.static-page-headers.resource-policy */
const RESOURCE_POLICY = "Cross-Origin-Resource-Policy";

/** @hime5 workers-otel.static-page-headers.static-page-headers-options */
export type StaticPageHeadersOptions = Readonly<{
  assetsDir: string;
  home?: string;
  scriptSources: Readonly<Record<string, readonly string[]>>;
  connectSources?: readonly string[];
  permissions: Readonly<Record<string, string>>;
  headTags: readonly HtmlTagDescriptor[];
}>;

/** @hime5 workers-otel.static-page-headers.html-extension */
const HTML_EXTENSION = ".html";

/** @hime5 workers-otel.static-page-headers.html-file */
export type HtmlFile = Readonly<{ fileName: string; html: string }>;

/** @hime5 workers-otel.static-page-headers.rule */
interface Rule {
  readonly pattern: string;
  readonly headers: Readonly<Record<string, string>>;
}

const scriptSourcesOf =
  (scriptSources: StaticPageHeadersOptions["scriptSources"]) =>
  ({ page, scripts }: Page): readonly string[] => [
    ...pipe(
      Rec.toEntries(scriptSources),
      Arr.filter(([scope]) => page === scope || Str.startsWith(`${scope}/`)(page)),
      Arr.flatMap(([, sources]) => sources),
    ),
    ...scripts,
  ];

const headersOf =
  (options: StaticPageHeadersOptions) =>
  ({ pattern, page, pages }: PageRule): Rule => {
    const script = pipe(pages, Arr.flatMap(scriptSourcesOf(options.scriptSources)));
    return {
      pattern,
      headers: {
        ...SECURITY_HEADERS_CREDENTIALLESS,
        ...Rec.getSomes({ "Permissions-Policy": Rec.get(options.permissions, page) }),
        "Content-Security-Policy": contentSecurityPolicy({
          script: Arr.dedupe(script),
          style: pipe(
            pages,
            Arr.flatMap(({ styles }) => styles),
            Arr.dedupe,
          ),
          image: ["blob:"],
          connect: options.connectSources ?? [],
          styleAttr: true,
        }),
      },
    };
  };

const headersFile = (options: StaticPageHeadersOptions, pages: readonly Page[]): string => {
  const layout = pageRules(options, pages);
  const ruleOf = headersOf(options);
  const base = ruleOf(layout.everyPath);
  const rules = pipe(layout.rules, Arr.map(ruleOf));
  const assets: Rule = {
    pattern: `/${options.assetsDir}/*`,
    headers: { ...SECURITY_HEADERS_CREDENTIALLESS, "Cache-Control": ASSET_CACHE_CONTROL },
  };
  return renderHeadersFile([
    [base.pattern, ...pipe(base.headers, Rec.remove(RESOURCE_POLICY), headerLines)],
    ...pipe(
      [...rules, assets],
      Arr.map(({ pattern, headers }) => [
        pattern,
        ...detachLines({ ...base.headers, ...headers }),
        ...headerLines(headers),
      ]),
    ),
  ]);
};

const pageIn = ({ fileName, html }: HtmlFile): Effect.Effect<Page> => {
  const isIndex = baseName(fileName) === INDEX_HTML;
  const page = Option.getOrElse(
    Option.liftPredicate(parent(fileName), () => isIndex),
    () => withoutExtension(fileName),
  );
  return Effect.all(
    { scripts: inlineScriptHashes(html), styles: inlineStyleHashes(html) },
    { concurrency: 1 },
  ).pipe(Effect.map((hashes) => ({ page, isIndex, ...hashes })));
};

export const bundleHeaders =
  (options: StaticPageHeadersOptions) =>
  (files: readonly HtmlFile[]): Effect.Effect<string> =>
    pipe(
      files,
      Arr.filter(({ fileName }) => Str.endsWith(HTML_EXTENSION)(fileName)),
      (html) => Effect.forEach(html, pageIn, { concurrency: 1 }),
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

import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, Record as Rec, String as Str, pipe } from "effect";

import { bundleHeaders } from "./static-page-headers.ts";
import { inlineScriptHashes, inlineStyleHashes } from "./static.ts";

/** @hime5 workers-otel.test.browser-checks.checkpoint */
const CHECKPOINT = "headers";

/** @hime5 workers-otel.test.browser-checks.snippet */
interface Snippet {
  readonly html: string;
  readonly scripts: number;
  readonly styles: number;
}

/** @hime5 workers-otel.test.browser-checks.snippets */
const SNIPPETS: readonly Snippet[] = [
  { html: '<script type="">1</script>', scripts: 1, styles: 0 },
  { html: '<script type="text/ecmascript">1</script>', scripts: 1, styles: 0 },
  { html: '<script type="TEXT/JavaScript">1</script>', scripts: 1, styles: 0 },
  { html: '<script type="importmap">{}</script>', scripts: 1, styles: 0 },
  { html: '<script type="speculationrules">{}</script>', scripts: 1, styles: 0 },
  { html: '<script type="application/json">{}</script>', scripts: 0, styles: 0 },
  { html: '<script src="/a.js"></script>', scripts: 0, styles: 0 },
  { html: "<noscript><style>a{}</style></noscript>", scripts: 0, styles: 1 },
  {
    html: '<div><template shadowrootmode="open"><style>a{}</style></template></div>',
    scripts: 0,
    styles: 1,
  },
];

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "workers-otel.write-static-headers.checked-elements",
  owns: [
    "src/write-static-headers/static.ts#inlineScriptHashes",
    "src/write-static-headers/static.ts#inlineStyleHashes",
  ],
  law: {
    statement:
      "Every inline script and style that a browser checks against the policy is hashed: JavaScript MIME types, an empty type, module, importmap, speculationrules, styles in noscript and in a declarative shadow root. Data blocks and scripts with a source are not.",
    authority: "HTML Standard, prepare the script element; Content Security Policy Level 3",
    limits: "One element for each snippet.",
  },
  histories: { enumerated: SNIPPETS },
  model: ({ scripts, styles }) => ({ scripts, styles }),
  driver: ({ html }, observe) =>
    Effect.gen(function* hashes() {
      const scripts = yield* inlineScriptHashes(html);
      const styles = yield* inlineStyleHashes(html);
      observe(CHECKPOINT, { scripts: scripts.length, styles: styles.length });
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "checked elements are hashed", valuesIn(observations), [expected]) ?? pass,
});

/** @hime5 workers-otel.test.browser-checks.one-value */
const ONE_VALUE = 1;

/** @hime5 workers-otel.test.browser-checks.served */
type Served = Readonly<Record<string, readonly string[]>>;

const patternApplies = (pattern: string, path: string): boolean => {
  if (Str.endsWith("*")(pattern)) {
    return Str.startsWith(Str.replace("*", "")(pattern))(path);
  }
  return pattern === path;
};

const withLine = (served: Served, line: string): Served => {
  const detached = Str.replace("  ! ", "")(line);
  if (detached !== line) {
    return Rec.remove(served, detached);
  }
  const [name, ...value] = pipe(line, Str.trim, Str.split(": "));
  return Rec.set(served, name, [...(served[name] ?? []), Arr.join(value, ": ")]);
};

const servedHeaders = (file: string, path: string): Served => {
  let served: Served = {};
  let isServed = false;
  for (const line of pipe(file, Str.split("\n"), Arr.filter(Str.isNonEmpty))) {
    if (Str.startsWith("/")(line)) {
      isServed = patternApplies(line, path);
    } else if (isServed) {
      served = withLine(served, line);
    }
  }
  return served;
};

const styleOf = (page: string): string => `<style>.${page}{}</style>`;

/** @hime5 workers-otel.test.browser-checks.visit */
interface Visit {
  readonly path: string;
  readonly page: string;
  readonly permissions: string;
}

/** @hime5 workers-otel.test.browser-checks.default-permissions */
const DEFAULT_PERMISSIONS = "camera=(), geolocation=(), microphone=(), payment=(), usb=()";

/** @hime5 workers-otel.test.browser-checks.visits */
const VISITS: readonly Visit[] = [
  { path: "/", page: "root", permissions: DEFAULT_PERMISSIONS },
  { path: "/site/", page: "home", permissions: DEFAULT_PERMISSIONS },
  { path: "/work/", page: "work", permissions: "camera=(self)" },
  { path: "/work/day/", page: "day", permissions: DEFAULT_PERMISSIONS },
  { path: "/about", page: "about", permissions: DEFAULT_PERMISSIONS },
  { path: "/work/notes", page: "notes", permissions: "camera=(self)" },
  { path: "/scan", page: "scan", permissions: "camera=(self)" },
  { path: "/no/such/page", page: "missing", permissions: DEFAULT_PERMISSIONS },
  { path: "/work/no-such-page", page: "missing", permissions: "camera=(self)" },
  { path: "/work/day/no-such-page", page: "missing", permissions: DEFAULT_PERMISSIONS },
  { path: "/deep/route/of/a/single-page-app", page: "root", permissions: DEFAULT_PERMISSIONS },
];

oracleProperty({
  id: "workers-otel.write-static-headers.pages-below-pages",
  owns: ["src/write-static-headers/static-page-headers.ts#bundleHeaders"],
  law: {
    statement:
      "Every path is served with one value of each header and the policy of the page that answers it, also below another page, whose rule matches it too, at the root of a site whose home is elsewhere, for a page that is a file of its own, and for a path that no page has.",
    authority:
      "Cloudflare applies every matching rule of _headers in order, joins the values and removes the names a rule detaches.",
    limits: "Eight pages, the order of the output files as the bundler gives it.",
  },
  histories: { enumerated: VISITS },
  model: ({ permissions }) => ({ single: true, own: true, permissions: [permissions] }),
  driver: ({ path, page }, observe) =>
    Effect.gen(function* visit() {
      const file = yield* bundleHeaders({
        assetsDir: "work/assets",
        home: "site",
        scriptSources: {},
        permissions: { work: "camera=(self)", scan: "camera=(self)" },
        headTags: [],
      })([
        { fileName: "work/day/index.html", html: styleOf("day") },
        { fileName: "work/index.html", html: styleOf("work") },
        { fileName: "site/index.html", html: styleOf("home") },
        { fileName: "index.html", html: styleOf("root") },
        { fileName: "about.html", html: styleOf("about") },
        { fileName: "scan.html", html: styleOf("scan") },
        { fileName: "404.html", html: styleOf("missing") },
        { fileName: "work/notes.html", html: styleOf("notes") },
      ]);
      const hashes = yield* inlineStyleHashes(styleOf(page));
      const served = servedHeaders(file, path);
      const policies = Arr.join(served["Content-Security-Policy"] ?? [], "\n");
      observe(CHECKPOINT, {
        single: pipe(
          Rec.values(served),
          Arr.every((values) => values.length === ONE_VALUE),
        ),
        own: pipe(
          hashes,
          Arr.every((hash) => Str.includes(hash)(policies)),
        ),
        permissions: served["Permissions-Policy"],
      });
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "one value of each header", valuesIn(observations), [expected]) ?? pass,
});

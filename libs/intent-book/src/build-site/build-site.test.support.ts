import { Array as Arr, Effect, Option, pipe, Record as Rec, String as Str } from "effect";
import type { Schema } from "effect";
import type { Element, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import { selectAll } from "hast-util-select";
import { toString as textOf } from "mdast-util-to-string";

import type { Book, Skill } from "#/book/index.ts";
import { parseSkill } from "#/book/index.ts";
import type { SiteFile } from "#/site-file.ts";

import { buildSite } from "./build-site.ts";

/**
 * Skill text of a core server-setup skill that other skills require.
 * @hime5 intent-book.test.build-site.setup
 */
const SETUP = pipe(
  [
    "---",
    "name: server-setup",
    "description: Create the router.",
    "metadata:",
    "  type: core",
    "  library_version: '11.32.0'",
    "---",
    "",
    "# Server setup",
    "",
    "Start here.",
  ],
  Arr.join("\n"),
);

/**
 * Skill text of a composition skill with requirements, sources, links of every kind and a mistakes
 * section.
 * @hime5 intent-book.test.build-site.auth
 */
export const AUTH = pipe(
  [
    "---",
    "name: auth",
    "description: Implement JWT authentication. Use when protecting procedures.",
    "metadata:",
    "  type: composition",
    "  library_version: '11.32.0'",
    "requires:",
    "  - server-setup",
    "sources:",
    "  - trpc/trpc:www/docs/server/authorization.md",
    "  - trpc/trpc:www/docs/**/*.md",
    "---",
    "",
    "# Authorization",
    "",
    "See [setup](../server-setup/SKILL.md) and [CORS](references/client-cors.md#headers).",
    "",
    "Run [the check](scripts/check.sh), then read [the spec](../_artifacts/skill_spec.md#why) and the [README](../../README.md).",
    "",
    "## Create context",
    "",
    "```ts",
    "const a = 1",
    "```",
    "",
    "### Cookies",
    "",
    "## Common Mistakes",
    "",
    "### CRITICAL: Throwing in createContext",
    "",
    "Do not.",
  ],
  Arr.join("\n"),
);

/**
 * Reference document bundled with the auth skill, linked by heading.
 * @hime5 intent-book.test.build-site.cors
 */
const CORS = "# Client CORS\n\n## Headers\n\nSet them.\n";

/** Parses the auth skill with its bundled reference. */
const authSkill = (): Effect.Effect<Skill, Schema.SchemaError | Error> =>
  parseSkill({
    name: "auth",
    text: AUTH,
    references: [{ file: "references/client-cors.md", text: CORS }],
  });

/**
 * Package of two skills the site tests build from.
 * @hime5 intent-book.test.build-site.book
 */
const book = Effect.gen(function* makeBook() {
  const setup = yield* parseSkill({ name: "server-setup", text: SETUP, references: [] });
  const auth = yield* authSkill();
  const value: Book = {
    name: "@trpc/server",
    version: "11.32.0",
    description: "The server of tRPC.",
    repository: Option.some("https://github.com/trpc/trpc"),
    directory: Option.some("packages/server"),
    homepage: Option.none(),
    skills: [setup, auth],
  };
  return value;
});

/**
 * Path of the page the site writes for the auth skill.
 * @hime5 intent-book.test.build-site.auth-page
 */
export const AUTH_PAGE = "@trpc/server/auth/index.html";

/** Builds the site of the sample package with the given base path and landing choice. */
export const build = (
  options: { readonly base?: string; readonly landing?: boolean } = {},
): Effect.Effect<readonly SiteFile[], Schema.SchemaError | Error> =>
  Effect.gen(function* built() {
    const value = yield* book;
    return yield* buildSite({
      books: [value],
      base: options.base ?? "/",
      landing: options.landing ?? true,
    });
  });

/** Content of the built file at a path, empty when the site has none. */
export const contentAt =
  (files: readonly SiteFile[]) =>
  (path: string): string =>
    pipe(
      files,
      Arr.findFirst((file) => file.path === path),
      Option.map((file) => file.content),
      Option.getOrElse(() => ""),
    );

/** Parses the built HTML file at a path into a tree for queries. */
export const page =
  (files: readonly SiteFile[]) =>
  (path: string): Root =>
    fromHtml(contentAt(files)(path));

/** Texts of the elements a selector matches in a page. */
export const textsOf =
  (tree: Root) =>
  (selector: string): readonly string[] =>
    pipe(
      selectAll(selector, tree),
      Arr.map((node) => textOf(node)),
    );

/** Link target of an element, when it has one. */
const hrefOf = (node: Element): Option.Option<string> =>
  pipe(Rec.get({ ...node.properties }, "href"), Option.map(String));

/** Link targets of the elements a selector matches in a page. */
export const hrefsOf =
  (tree: Root) =>
  (selector: string): readonly string[] =>
    pipe(selectAll(selector, tree), Arr.map(hrefOf), Arr.getSomes);

/** Sorted paths of every file the site wrote. */
export const pathsOf = (files: readonly SiteFile[]): readonly string[] =>
  pipe(
    files,
    Arr.map((file) => file.path),
    Arr.sortBy(Str.Order),
  );

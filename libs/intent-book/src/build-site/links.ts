import { Array as Arr, Function as Fn, Option, pipe, Record as Rec, String as Str } from "effect";

import { routeOf } from "#/book/index.ts";
import type { Book, Skill } from "#/book/index.ts";
import type { LinkResolver } from "#/render-markdown.ts";

/** Pair of a skill-relative source path and the site URL it is published at. */
type Target = readonly [string, string];

/**
 * Matches the slash a route starts with, removed before a route is joined to a base or used as a
 * file path.
 * @hime5 intent-book.links.leading-slash
 */
const LEADING_SLASH = /^\//u;

/**
 * Placeholder origin that lets relative links in a document be resolved with the URL parser without
 * touching a real host.
 * @hime5 intent-book.links.placeholder-origin
 */
const ORIGIN = "https://intent-book.invalid/";

/**
 * Directory the skills sit in, which links must point inside to be rewritten to site pages.
 * @hime5 intent-book.links.skills-root
 */
const SKILLS_ROOT = "skills/";

/**
 * Prefix of repository URLs that can be linked to a file view, so links outside the skills open the
 * file on GitHub.
 * @hime5 intent-book.links.github-prefix
 */
const GITHUB = "https://github.com/";

/**
 * File name of a skill's main document inside its directory.
 * @hime5 intent-book.links.skill-file
 */
const SKILL_FILE = "SKILL.md";

/** Prefixes a route with the base path the site is served under. */
export const withBase =
  (base: string) =>
  (route: string): string =>
    `${base}${Str.replace(LEADING_SLASH, "")(route)}`;

/** Turns a route into the relative path of the file written for it. */
export const fileOf = (route: string): string => Str.replace(LEADING_SLASH, "")(route);

/**
 * Path of a skill's main document relative to the skills directory, the key links from Markdown
 * resolve to.
 */
export const sourcePath = (skill: Skill): string => `${skill.name}/${SKILL_FILE}`;

/** Path of a skill's reference file relative to the skills directory. */
export const referencePath = (input: { readonly skill: Skill; readonly file: string }): string =>
  `${input.skill.name}/${input.file}`;

/** Maps every source file of a skill, its SKILL.md and references, to the site URL of its page. */
const targetsOf =
  (slug: string, base: string) =>
  (skill: Skill): readonly Target[] => {
    const own: Target = [
      sourcePath(skill),
      withBase(base)(routeOf(slug, { kind: "skill", name: skill.name })),
    ];
    const referenced = pipe(
      skill.references,
      Arr.map((reference): Target => [
        referencePath({ skill, file: reference.file }),
        withBase(base)(
          routeOf(slug, { kind: "reference", name: skill.name, file: reference.file }),
        ),
      ]),
    );
    return Arr.prepend(referenced, own);
  };

/**
 * Finds the site page a resolved link points to when it lands on a published skill file, keeping
 * its fragment.
 */
const pageTarget = (targets: Readonly<Record<string, string>>, url: URL): Option.Option<string> =>
  pipe(
    fileOf(url.pathname),
    Option.liftPredicate(Str.startsWith(SKILLS_ROOT)),
    Option.map(Str.slice(SKILLS_ROOT.length)),
    Option.flatMap((file) => Rec.get(targets, file)),
    Option.map((target) => `${target}${url.hash}`),
  );

/**
 * Rewrites a link to a file outside the published pages into a GitHub blob URL of the book's
 * repository.
 */
const repositoryFile = (book: Book, url: URL): Option.Option<string> =>
  pipe(
    book.repository,
    Option.filter(Str.startsWith(GITHUB)),
    Option.map((repository) => {
      const directory = pipe(
        book.directory,
        Option.map((value) => `/${value}`),
        Option.getOrElse(Fn.constant("")),
      );
      return `${repository}/blob/HEAD${directory}${url.pathname}${url.hash}`;
    }),
  );

/**
 * Resolves a link from one document, preferring a site page and falling back to the repository
 * file.
 */
const resolveAgainst =
  (input: { readonly book: Book; readonly targets: Readonly<Record<string, string>> }) =>
  (document: string): LinkResolver =>
  (href) =>
    pipe(
      Option.liftThrowable(() => new URL(href, `${ORIGIN}${SKILLS_ROOT}${document}`))(),
      Option.flatMap((url) =>
        pipe(
          pageTarget(input.targets, url),
          Option.orElse(() => repositoryFile(input.book, url)),
        ),
      ),
    );

/**
 * Prepares link rewriting for a whole book so each document can turn relative Markdown links into
 * working site or GitHub URLs.
 */
export const linkResolver = (input: {
  readonly slug: string;
  readonly book: Book;
  readonly base: string;
}): ((document: string) => LinkResolver) => {
  const targets = pipe(
    input.book.skills,
    Arr.flatMap(targetsOf(input.slug, input.base)),
    Rec.fromEntries,
  );
  return resolveAgainst({ book: input.book, targets });
};

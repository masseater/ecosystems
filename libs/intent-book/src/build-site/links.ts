import { Array as Arr, Function as Fn, Option, pipe, Record as Rec, String as Str } from "effect";

import { routeOf } from "#/book/index.ts";
import type { Book, Skill } from "#/book/index.ts";
import type { LinkResolver } from "#/render-markdown.ts";

type Target = readonly [string, string];

/** @hime5 intent-book.links.leading-slash Matches the slash a route starts with, removed before a route is joined to a base or used as a file path. */
const LEADING_SLASH = /^\//u;

/** @hime5 intent-book.links.placeholder-origin Placeholder origin that lets relative links in a document be resolved with the URL parser without touching a real host. */
const ORIGIN = "https://intent-book.invalid/";

/** @hime5 intent-book.links.skills-root Directory the skills sit in, which links must point inside to be rewritten to site pages. */
const SKILLS_ROOT = "skills/";

/** @hime5 intent-book.links.github-prefix Prefix of repository URLs that can be linked to a file view, so links outside the skills open the file on GitHub. */
const GITHUB = "https://github.com/";

/** @hime5 intent-book.links.skill-file File name of a skill's main document inside its directory. */
const SKILL_FILE = "SKILL.md";

export const withBase =
  (base: string) =>
  (route: string): string =>
    `${base}${Str.replace(LEADING_SLASH, "")(route)}`;

export const fileOf = (route: string): string => Str.replace(LEADING_SLASH, "")(route);

export const sourcePath = (skill: Skill): string => `${skill.name}/${SKILL_FILE}`;

export const referencePath = (input: { readonly skill: Skill; readonly file: string }): string =>
  `${input.skill.name}/${input.file}`;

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

const pageTarget = (targets: Readonly<Record<string, string>>, url: URL): Option.Option<string> =>
  pipe(
    fileOf(url.pathname),
    Option.liftPredicate(Str.startsWith(SKILLS_ROOT)),
    Option.map(Str.slice(SKILLS_ROOT.length)),
    Option.flatMap((file) => Rec.get(targets, file)),
    Option.map((target) => `${target}${url.hash}`),
  );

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

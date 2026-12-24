import { SKILL_FILE } from "@r_masseater/glossary";
import { withoutPrefix } from "@r_masseater/quinvaro";
import { Array as Arr, Function as Fn, Option, pipe, Record as Rec, String as Str } from "effect";

import { routeOf } from "#/book/index.ts";
import type { Book, Skill } from "#/book/index.ts";
import type { LinkResolver } from "#/render-markdown.ts";

/** @hime5 intent-book.links.target */
type Target = readonly [string, string];

/** @hime5 intent-book.links.leading-slash */
const LEADING_SLASH = "/";

/** @hime5 intent-book.links.placeholder-origin */
const ORIGIN = "https://intent-book.invalid/";

/** @hime5 intent-book.links.github-prefix */
const GITHUB = "https://github.com/";

export const fileOf = withoutPrefix(LEADING_SLASH);

const urlPath = (path: string): string =>
  pipe(encodeURI(path), Str.replaceAll("?", "%3F"), Str.replaceAll("#", "%23"));

export const withBase =
  (base: string) =>
  (route: string): string =>
    urlPath(`${base}${fileOf(route)}`);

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

const decoded = Option.liftThrowable(decodeURIComponent);

/** @hime5 intent-book.links.site */
interface Site {
  readonly book: Book;
  readonly skillsUrl: string;
  readonly targets: Readonly<Record<string, string>>;
}

const skillsUrlOf = (book: Book): string => {
  const directory = pipe(
    book.directory,
    Option.map((value) => `${value}/`),
    Option.getOrElse(Fn.constant("")),
  );
  return new URL(`${directory}skills/`, ORIGIN).href;
};

const pageTarget = ({ skillsUrl, targets }: Site, url: URL): Option.Option<string> =>
  pipe(
    `${url.origin}${url.pathname}`,
    Option.liftPredicate(Str.startsWith(skillsUrl)),
    Option.map(Str.slice(skillsUrl.length)),
    Option.flatMap(decoded),
    Option.flatMap((file) => Rec.get(targets, file)),
    Option.map((target) => `${target}${url.hash}`),
  );

const repositoryFile = (book: Book, url: URL): Option.Option<string> =>
  pipe(
    book.repository,
    Option.filter(Str.startsWith(GITHUB)),
    Option.map((repository) => `${repository}/blob/HEAD${url.pathname}${url.hash}`),
  );

const resolveAgainst =
  (site: Site) =>
  (document: string): LinkResolver =>
  (href) =>
    pipe(
      Option.liftThrowable(() => new URL(href, `${site.skillsUrl}${urlPath(document)}`))(),
      Option.flatMap((url) =>
        pipe(
          pageTarget(site, url),
          Option.orElse(() => repositoryFile(site.book, url)),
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
  return resolveAgainst({ book: input.book, skillsUrl: skillsUrlOf(input.book), targets });
};

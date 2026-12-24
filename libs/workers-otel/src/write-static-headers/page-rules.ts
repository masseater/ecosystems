import { baseName, isInside, parent } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Order, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 workers-otel.page-rules.every-path */
const EVERY_PATH = "/*";

/** @hime5 workers-otel.page-rules.not-found-page */
const NOT_FOUND = "404";

/** @hime5 workers-otel.page-rules.page */
export type Page = Readonly<{
  page: string;
  isIndex: boolean;
  scripts: readonly string[];
  styles: readonly string[];
}>;

/** @hime5 workers-otel.page-rules.layout */
type Layout = Readonly<{
  home?: string;
  scriptSources: Readonly<Record<string, unknown>>;
  permissions: Readonly<Record<string, unknown>>;
}>;

/** @hime5 workers-otel.page-rules.page-rule */
export type PageRule = Readonly<{ pattern: string; page: string; pages: readonly Page[] }>;

/** @hime5 workers-otel.page-rules.page-rules */
type PageRules = Readonly<{ everyPath: PageRule; rules: readonly PageRule[] }>;

const isNotFound = ({ page, isIndex }: Page): boolean => !isIndex && baseName(page) === NOT_FOUND;

const isHomeIn =
  ({ home = "" }: Layout) =>
  ({ page, isIndex }: Page): boolean =>
    isIndex && (page === home || Str.isEmpty(page));

const isNamedIn =
  ({ scriptSources, permissions }: Layout) =>
  ({ page }: Page): boolean =>
    Rec.has(scriptSources, page) || Rec.has(permissions, page);

const homeRule = (home: Page): PageRule => {
  if (Str.isEmpty(home.page)) {
    return { pattern: "/", page: home.page, pages: [home] };
  }
  return { pattern: `/${home.page}/`, page: home.page, pages: [home] };
};

const enclosingOf =
  (directories: readonly Page[]) =>
  ({ page }: Page): string =>
    pipe(
      directories,
      Arr.filter((directory) => isInside(directory.page)(page)),
      Arr.map((directory) => directory.page),
      Arr.sortBy(Order.mapInput(Order.Number, Str.length)),
      Arr.last,
      Option.getOrElse(() => ""),
    );

export const pageRules = (layout: Layout, pages: readonly Page[]): PageRules => {
  const homes = pipe(pages, Arr.filter(isHomeIn(layout)));
  const directories = pipe(
    pages,
    Arr.filter((page) => page.isIndex && !isHomeIn(layout)(page)),
  );
  const files = pipe(
    pages,
    Arr.filter(({ isIndex }) => !isIndex),
  );
  const isNamed = isNamedIn(layout);
  const enclosing = enclosingOf(directories);
  const filesIn = (directory: string): readonly Page[] =>
    pipe(
      files,
      Arr.filter((file) => enclosing(file) === directory && (!isNamed(file) || isNotFound(file))),
    );
  const notFoundFor = ({ page }: Page): readonly Page[] =>
    pipe(
      files,
      Arr.filter((file) => isNotFound(file) && isInside(parent(file.page))(page)),
    );
  const rules = [
    ...pipe(homes, Arr.map(homeRule)),
    ...pipe(
      directories,
      Arr.sortBy(Order.mapInput(Order.String, ({ page }) => page)),
      Arr.map((directory) => ({
        pattern: `/${directory.page}/*`,
        page: directory.page,
        pages: [directory, ...filesIn(directory.page), ...notFoundFor(directory)],
      })),
    ),
    ...pipe(
      files,
      Arr.filter(isNamed),
      Arr.map((file) => ({ pattern: `/${file.page}`, page: file.page, pages: [file] })),
    ),
  ];
  return {
    everyPath: { pattern: EVERY_PATH, page: "", pages: [...homes, ...filesIn("")] },
    rules,
  };
};

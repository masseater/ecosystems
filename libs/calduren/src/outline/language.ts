import { defineLanguage } from "@r_masseater/quorvane";
import type { checkDraft } from "@r_masseater/quorvane";
import { Array as Arr, pipe } from "effect";

import { OutlineSchema } from "#/vocabulary/index.ts";
import type { Outline, Page } from "#/vocabulary/index.ts";

type Rule = Parameters<typeof checkDraft<Outline>>[0]["rules"][number];

/** @hime5 calduren.outline.listed-file */
interface ListedFile {
  readonly file: string;
  readonly path: readonly (string | number)[];
}

/** @hime5 calduren.outline.root-url */
const ROOT_URL = "file:///";

const listed = (
  pages: readonly Page[],
  path: readonly (string | number)[],
): readonly ListedFile[] =>
  pipe(
    pages,
    Arr.flatMap((page, index) => {
      const here = [...path, "pages", index];
      return [{ file: page.file, path: [...here, "file"] }, ...listed(page.pages ?? [], here)];
    }),
  );

const samePage = (one: ListedFile, other: ListedFile): boolean =>
  new URL(one.file, ROOT_URL).href === new URL(other.file, ROOT_URL).href;

const listedOnce: Rule = {
  name: "listed-once",
  describe: "every file is listed once",
  check: ({ groups }) => {
    const files = pipe(
      groups,
      Arr.flatMap((group, index) => listed(group.pages, ["groups", index])),
    );
    return pipe(
      files,
      Arr.filter((page, index) =>
        pipe(
          Arr.take(files, index),
          Arr.some((earlier) => samePage(earlier, page)),
        ),
      ),
      Arr.map(({ file, path }) => ({ path, message: `"${file}" is already listed above` })),
    );
  },
};

/** @hime5 calduren.outline.language */
export const calduren = defineLanguage<Outline>({
  name: "calduren",
  from: "@r_masseater/calduren",
  nodes: { outline: OutlineSchema },
  roots: ["outline"],
  schema: OutlineSchema,
  rules: [listedOnce],
  outputs: {},
});

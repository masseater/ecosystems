import { findPackageJSON } from "node:module";
import { pathToFileURL } from "node:url";

import { PACKAGE_JSON_FILE } from "@r_masseater/glossary";
import { Array as Arr, Function as Fn, Option, String as Str, pipe } from "effect";

/** @hime5 pnpm-files.find.data-first-arity */
const DATA_FIRST_ARITY = 2;

/** @hime5 pnpm-files.find.directory-suffix */
const DIRECTORY_SUFFIX = "/";

/** @hime5 pnpm-files.find.manifest-suffixes */
const MANIFEST_SUFFIXES = [`/${PACKAGE_JSON_FILE}`, `\\${PACKAGE_JSON_FILE}`];

const isManifest = (path: string): boolean =>
  pipe(
    MANIFEST_SUFFIXES,
    Arr.some((suffix) => Str.endsWith(suffix)(path)),
  );

const found = Option.liftThrowable(findPackageJSON);

export const findPackageJson: {
  (base: string | URL): (specifier: string) => Option.Option<string>;
  (specifier: string, base: string | URL): Option.Option<string>;
} = Fn.dual(DATA_FIRST_ARITY, (specifier: string, base: string | URL): Option.Option<string> =>
  Option.flatMap(found(specifier, base), Option.fromNullishOr),
);

const directoryUrl = (directory: string): URL => pathToFileURL(`${directory}${DIRECTORY_SUFFIX}`);

export const installedPackageJson = (name: string, directory: string): Option.Option<string> =>
  findPackageJson(name, directoryUrl(directory));

export const packageJsonAbove = (directory: string): Option.Option<string> =>
  Option.flatMap(found(directoryUrl(directory)), (file) =>
    Option.filter(Option.fromNullishOr(file), isManifest),
  );

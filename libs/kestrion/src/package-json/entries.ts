import { PACKAGE_JSON_FILE } from "@r_masseater/glossary";
import { withoutPrefix } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

import type { PackageJson } from "./package-json.ts";

/** @hime5 kestrion.entries.root-subpath */
const ROOT_SUBPATH = ".";

/** @hime5 kestrion.entries.subpath-prefix */
const SUBPATH_PREFIX = "./";

/** @hime5 kestrion.entries.manifest-subpath */
const MANIFEST_SUBPATH = `${SUBPATH_PREFIX}${PACKAGE_JSON_FILE}`;

/** @hime5 kestrion.entries.wildcard */
const WILDCARD = "*";

/** @hime5 kestrion.entries.unconditional */
const UNCONDITIONAL = "default";

/** @hime5 kestrion.entries.entry-target */
type EntryTarget = Readonly<{ condition: string; file: string }>;

/** @hime5 kestrion.entries.public-entry */
type PublicEntry = Readonly<{
  subpath: string;
  specifier: string;
  targets: readonly EntryTarget[];
}>;

const subpathsIn = (exportsField: unknown): readonly (readonly [string, unknown])[] => {
  const root: readonly (readonly [string, unknown])[] = [[ROOT_SUBPATH, exportsField]];
  return pipe(
    Option.liftPredicate(exportsField, Predicate.isObject),
    Option.map(Rec.toEntries),
    Option.filter(Arr.every(([subpath]) => Str.startsWith(ROOT_SUBPATH)(subpath))),
    Option.getOrElse(() => root),
  );
};

const targetsIn =
  (condition: string) =>
  (held: unknown): readonly EntryTarget[] => {
    if (Predicate.isString(held)) {
      return [{ condition, file: withoutPrefix(SUBPATH_PREFIX)(held) }];
    }
    if (Arr.isArray(held)) {
      return pipe(held, Arr.flatMap(targetsIn(condition)));
    }
    return pipe(
      Option.liftPredicate(held, Predicate.isObject),
      Option.map(Rec.toEntries),
      Option.getOrElse((): readonly [string, unknown][] => []),
      Arr.flatMap(([nested, value]) => targetsIn(nested)(value)),
    );
  };

const specifierIn = (name: string | undefined, subpath: string): string => {
  const below = pipe(subpath, withoutPrefix(ROOT_SUBPATH));
  return `${name ?? ROOT_SUBPATH}${below}`;
};

const isPublic = (subpath: string): boolean =>
  subpath !== MANIFEST_SUBPATH && !Str.includes(WILDCARD)(subpath);

export const publicEntriesOf = ({
  name,
  exports: exportsField,
}: Pick<PackageJson, "name" | "exports">): readonly PublicEntry[] =>
  pipe(
    subpathsIn(exportsField),
    Arr.filter(([subpath]) => isPublic(subpath)),
    Arr.map(([subpath, held]) => ({
      subpath,
      specifier: specifierIn(name, subpath),
      targets: targetsIn(UNCONDITIONAL)(held),
    })),
    Arr.filter(({ targets }) => Arr.isReadonlyArrayNonEmpty(targets)),
  );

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

/** @hime5 kestrion.entries.types-condition */
const TYPES = "types";

/** @hime5 kestrion.entries.entry-target */
type EntryTarget = Readonly<{ condition: string; conditions: readonly string[]; file: string }>;

/** @hime5 kestrion.entries.manifest-fields */
type ManifestFields = Pick<PackageJson, "name" | "exports" | "main" | "types" | "typings">;

/** @hime5 kestrion.entries.public-entry */
type PublicEntry = Readonly<{
  subpath: string;
  specifier: string;
  targets: readonly EntryTarget[];
}>;

const legacyTargetsOf = ({
  types,
  typings,
  main,
}: ManifestFields): Readonly<Record<string, string>> =>
  Rec.getSomes({
    [TYPES]: pipe(
      Option.fromUndefinedOr(types),
      Option.orElse(() => Option.fromUndefinedOr(typings)),
    ),
    [UNCONDITIONAL]: Option.fromUndefinedOr(main),
  });

const exportsOf = (manifest: ManifestFields): unknown => {
  if (Predicate.isUndefined(manifest.exports)) {
    return legacyTargetsOf(manifest);
  }
  return manifest.exports;
};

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
  (conditions: readonly string[]) =>
  (held: unknown): readonly EntryTarget[] => {
    if (Predicate.isString(held)) {
      const condition = pipe(
        Arr.last(conditions),
        Option.getOrElse(() => UNCONDITIONAL),
      );
      return [{ condition, conditions, file: withoutPrefix(SUBPATH_PREFIX)(held) }];
    }
    if (Arr.isArray(held)) {
      return pipe(held, Arr.flatMap(targetsIn(conditions)));
    }
    return pipe(
      Option.liftPredicate(held, Predicate.isObject),
      Option.map(Rec.toEntries),
      Option.getOrElse((): readonly [string, unknown][] => []),
      Arr.flatMap(([nested, value]) => targetsIn([...conditions, nested])(value)),
    );
  };

const specifierIn = (name: string | undefined, subpath: string): string => {
  const below = pipe(subpath, withoutPrefix(ROOT_SUBPATH));
  return `${name ?? ROOT_SUBPATH}${below}`;
};

const isPublic = (subpath: string): boolean =>
  subpath !== MANIFEST_SUBPATH && !Str.includes(WILDCARD)(subpath);

export const publicEntriesOf = (manifest: ManifestFields): readonly PublicEntry[] =>
  pipe(
    subpathsIn(exportsOf(manifest)),
    Arr.filter(([subpath]) => isPublic(subpath)),
    Arr.map(([subpath, held]) => ({
      subpath,
      specifier: specifierIn(manifest.name, subpath),
      targets: targetsIn([])(held),
    })),
    Arr.filter(({ targets }) => Arr.isReadonlyArrayNonEmpty(targets)),
  );

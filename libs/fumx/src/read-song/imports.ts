import { Array as Arr, Option, Record as Rec, pipe } from "effect";
import { AstUtils, isReference } from "langium";
import type { AstNode, URI } from "langium";

import type { Effect } from "#/song/index.ts";
import { isDeclaration, isSong } from "#generated/langium/ast.ts";
import type { Declaration, Song as SongNode } from "#generated/langium/ast.ts";

import { declarationsOf, isNamed, namespaceOf } from "./declarations.ts";
import type { Declarations } from "./declarations.ts";
import { pathFrom } from "./plugins.ts";
import { problemAt } from "./problem.ts";
import type { From, Problem } from "./problem.ts";
import { importedUriOf } from "./scope.ts";

/**
 * Declaration groups a song may take from other files through import, with their file paths still
 * to be rebased.
 */
export type Shared = Pick<
  Declarations,
  "samples" | "kits" | "instruments" | "buses" | "tracks" | "plugins"
>;

/**
 * Address of the document an AST node was parsed from, used to group declarations by the file they
 * came from.
 */
const uriOf: From<AstNode, URI> = (node) => AstUtils.getDocument(node).uri;

/**
 * Declarations that a declaration points at through its cross-references, so an import also brings
 * what the imported names depend on.
 */
const referencedOf: From<Declaration, readonly Declaration[]> = (declaration) =>
  AstUtils.streamAst(declaration)
    .flatMap((node) => AstUtils.streamReferences(node))
    .map((info) => info.reference)
    .filter((reference) => isReference(reference))
    .map((reference) => reference.ref)
    .filter((target) => isDeclaration(target))
    .toArray();

/**
 * Grows a set of imported declarations until it includes everything they reference outside the
 * importing file.
 */
const closureOf =
  (home: string): From<readonly Declaration[], readonly Declaration[]> =>
  (found) => {
    const referenced = pipe(
      found,
      Arr.flatMap((declaration) => referencedOf(declaration)),
      Arr.filter((declaration) => uriOf(declaration).toString() !== home),
    );
    const grown = Arr.fromIterable(new Set(Arr.appendAll(found, referenced)));
    if (grown.length === found.length) {
      return found;
    }
    return closureOf(home)(grown);
  };

/**
 * Every declaration in the imported file that shares a name with the import target, since several
 * declarations may use one name in different namespaces.
 */
const namesakesOf: From<Declaration, readonly Declaration[]> = (target) => {
  const root = AstUtils.getDocument(target).parseResult.value;
  if (!isSong(root) || !isNamed(target)) {
    return [target];
  }
  return pipe(
    root.declarations,
    Arr.filter((declaration) => isNamed(declaration) && declaration.name === target.name),
  );
};

/**
 * Collects the declarations a song brings in through its import statements, together with
 * everything they depend on.
 */
const importedDeclarationsOf: From<SongNode, readonly Declaration[]> = (song) =>
  closureOf(uriOf(song).toString())(
    pipe(
      song.imports,
      Arr.flatMap((node) => node.symbols),
      Arr.flatMap((symbol) => Option.toArray(Option.fromNullishOr(symbol.target.ref))),
      Arr.filter((target) => isDeclaration(target)),
      Arr.flatMap((target) => namesakesOf(target)),
    ),
  );

/**
 * Rewrites the file paths inside a plugin or reverb effect so they resolve from the importing song.
 */
const effectWith: From<From<string, string>, From<Effect, Effect>> = (fix) => (effect) => {
  if (effect.kind === "plugin") {
    return { ...effect, module: fix(effect.module) };
  }
  if (effect.kind === "reverb") {
    return {
      ...effect,
      left: fix(effect.left),
      right: pipe(
        effect.right,
        Option.map((path) => fix(path)),
      ),
    };
  }
  return effect;
};

/** Rewrites the file paths of a whole effect chain so they resolve from the importing song. */
const effectsWith: From<From<string, string>, From<readonly Effect[], readonly Effect[]>> =
  (fix) => (fx) =>
    pipe(
      fx,
      Arr.map((effect) => effectWith(fix)(effect)),
    );

/** Sound source of an imported instrument, either a plugin or sampled zones. */
type Source = Shared["instruments"][number]["source"];

/**
 * Rewrites the plugin module or sample zone paths of an instrument source so they resolve from the
 * importing song.
 */
const sourceWith: From<From<string, string>, From<Source, Source>> = (fix) => (source) => {
  if (source.kind === "plugin") {
    return { ...source, module: fix(source.module) };
  }
  return {
    ...source,
    zones: pipe(
      source.zones,
      Arr.map((zone) => ({ ...zone, path: fix(zone.path) })),
    ),
  };
};

/**
 * Moves every file path in declarations read from another file so it resolves from the importing
 * song's folder.
 */
const rebased: From<From<string, string>, From<Shared, Shared>> = (fix) => (shared) => {
  const effects = effectsWith(fix);
  return {
    samples: pipe(
      shared.samples,
      Arr.map((sample) => ({ ...sample, path: fix(sample.path) })),
    ),
    kits: pipe(
      shared.kits,
      Arr.map((kit) => ({
        ...kit,
        voices: pipe(
          kit.voices,
          Arr.map((voice) =>
            Option.match(voice.plugin, {
              onNone: () => ({ ...voice, path: fix(voice.path) }),
              onSome: (use) => ({
                ...voice,
                plugin: Option.some({ ...use, module: fix(use.module) }),
              }),
            }),
          ),
        ),
      })),
    ),
    instruments: pipe(
      shared.instruments,
      Arr.map((instrument) => ({ ...instrument, source: sourceWith(fix)(instrument.source) })),
    ),
    buses: pipe(
      shared.buses,
      Arr.map((bus) => ({ ...bus, fx: effects(bus.fx) })),
    ),
    tracks: pipe(
      shared.tracks,
      Arr.map((track) => ({ ...track, fx: effects(track.fx) })),
    ),
    plugins: pipe(
      shared.plugins,
      Arr.map((plugin) => ({ ...plugin, module: fix(plugin.module) })),
    ),
  };
};

/** Concatenates several sets of shared declarations into one, group by group. */
const joined: From<readonly Shared[], Shared> = (parts) => ({
  samples: pipe(
    parts,
    Arr.flatMap((part) => part.samples),
  ),
  kits: pipe(
    parts,
    Arr.flatMap((part) => part.kits),
  ),
  instruments: pipe(
    parts,
    Arr.flatMap((part) => part.instruments),
  ),
  buses: pipe(
    parts,
    Arr.flatMap((part) => part.buses),
  ),
  tracks: pipe(
    parts,
    Arr.flatMap((part) => part.tracks),
  ),
  plugins: pipe(
    parts,
    Arr.flatMap((part) => part.plugins),
  ),
});

/**
 * Reads the declarations a song imports from other files, with their paths rebased to the song's
 * folder.
 */
export const importedOf: From<SongNode, Shared> = (song) => {
  const home = uriOf(song);
  const byModule = Arr.groupBy(importedDeclarationsOf(song), (node) => uriOf(node).toString());
  const moduleOf: From<Arr.NonEmptyReadonlyArray<Declaration>, Shared> = (nodes) => {
    const fix = pathFrom(home)(uriOf(Arr.headNonEmpty(nodes)));
    return rebased(fix)(declarationsOf(nodes).value);
  };
  return joined(
    pipe(
      Rec.values(byModule),
      Arr.map((nodes) => moduleOf(nodes)),
    ),
  );
};

/**
 * Merges imported declarations ahead of a song's own declarations so both can be used by the song.
 */
export const withImported: From<Shared, From<Declarations, Declarations>> =
  (imported) => (local) => ({
    ...local,
    ...joined([imported, local]),
  });

/**
 * Namespaced key of a named declaration, used to detect a local name that collides with an imported
 * one.
 */
const nameKeyOf: From<Declaration, Option.Option<string>> = (node) =>
  pipe(
    Option.liftPredicate(node, isNamed),
    Option.map((named) => `${namespaceOf(named)}:${named.name}`),
  );

/** Reports local declarations whose name collides with a name the song imports. */
export const clashProblemsOf: From<SongNode, readonly Problem[]> = (song) => {
  const imported = new Set(
    pipe(
      importedDeclarationsOf(song),
      Arr.flatMap((node) => Option.toArray(nameKeyOf(node))),
    ),
  );
  return pipe(
    song.declarations,
    Arr.filter(isNamed),
    Arr.filter((node) => imported.has(`${namespaceOf(node)}:${node.name}`)),
    Arr.map((node) => problemAt(node)("name")(`${node.name} は import した名前と重なっています`)),
  );
};

/** Reports import statements that point at a file that does not exist. */
export const missingProblemsOf =
  (exists: From<URI, boolean>): From<SongNode, readonly Problem[]> =>
  (song) =>
    pipe(
      song.imports,
      Arr.filter((node) => !exists(importedUriOf(node))),
      Arr.map((node) => problemAt(node)("path")(`${node.path} というファイルがありません`)),
    );

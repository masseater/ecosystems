import { Array as Arr, Function as Fn, Option, Record as Rec, pipe } from "effect";

import type { PackageJson } from "./package-json.ts";

/** @hime5 node-repo.dependencies.data-first-arity */
const DATA_FIRST_ARITY = 2;

/** @hime5 node-repo.dependencies.dependency-section-by-name */
export const DEPENDENCY_SECTION = {
  dependencies: "dependencies",
  devDependencies: "devDependencies",
  optionalDependencies: "optionalDependencies",
  peerDependencies: "peerDependencies",
} as const;

/** @hime5 node-repo.dependencies.sections */
export const DEPENDENCY_SECTIONS = [
  DEPENDENCY_SECTION.dependencies,
  DEPENDENCY_SECTION.devDependencies,
  DEPENDENCY_SECTION.optionalDependencies,
  DEPENDENCY_SECTION.peerDependencies,
] as const;

export type DependencySection = (typeof DEPENDENCY_SECTIONS)[number];

/** @hime5 node-repo.dependencies.runtime-sections */
export const RUNTIME_SECTIONS = [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
] as const satisfies readonly DependencySection[];

/** @hime5 node-repo.dependencies.dependency-manifest */
export type DependencyManifest = Pick<PackageJson, DependencySection>;

export const namesIn: {
  (sections: readonly DependencySection[]): (manifest: DependencyManifest) => readonly string[];
  (manifest: DependencyManifest, sections: readonly DependencySection[]): readonly string[];
} = Fn.dual(
  DATA_FIRST_ARITY,
  (manifest: DependencyManifest, sections: readonly DependencySection[]): readonly string[] =>
    pipe(
      sections,
      Arr.flatMap((section) => Rec.keys(manifest[section] ?? {})),
      Arr.dedupe,
    ),
);

export const runtimeDependencyNames = (manifest: PackageJson): readonly string[] =>
  namesIn(manifest, RUNTIME_SECTIONS);

export const optionalPeerNames = ({ peerDependenciesMeta }: PackageJson): readonly string[] =>
  pipe(
    Option.fromUndefinedOr(peerDependenciesMeta),
    Option.map(Rec.filter(({ optional }) => optional === true)),
    Option.map(Rec.keys),
    Option.getOrElse((): readonly string[] => []),
  );

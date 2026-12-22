/** @hime5 repo-kit.package-dependencies.dependency-entry */
export interface DependencyEntry {
  readonly packageName: string;
  readonly specifier: string;
  readonly declarationsPath: string;
  readonly installedDirectory: string;
}

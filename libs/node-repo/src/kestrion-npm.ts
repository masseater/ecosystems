export {
  PackageJsonUnreadable,
  decodePackageJson,
  decodeVersionedPackageJson,
  readPackageJson,
  readRawPackageJson,
  readVersionedPackageJson,
  updatePackageJson,
  writePackageJson,
} from "#/read-npm/index.ts";
export type { PackageJsonFields } from "#/read-npm/index.ts";
export { repositoryUrl, unscopedNameOf } from "#/package-json/index.ts";

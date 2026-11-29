import { Array as Arr, Order, pipe } from "effect";
import semver from "semver";

const NO_PRERELEASE = null;

/** @internal */
export const newerVersions = (reviewed: string, versions: readonly string[]): readonly string[] => {
  const followsPrereleases = semver.prerelease(reviewed) !== NO_PRERELEASE;
  return pipe(
    versions,
    Arr.filter(
      (version) =>
        semver.valid(version) !== null &&
        semver.gt(version, reviewed) &&
        (followsPrereleases || semver.prerelease(version) === NO_PRERELEASE),
    ),
    Arr.sort(Order.make<string>(semver.compare)),
  );
};

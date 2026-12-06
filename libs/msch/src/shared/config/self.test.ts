import { Array as Arr, Option, Order, Predicate, Record as Rec, String as Str, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import manifest from "#package.json" with { type: "json" };
import renovatePreset from "#renovate.json" with { type: "json" };

const SCOPE = "@r_masseater/";
const GROUP = "msch";

const scopedNames = (dependencies: Readonly<Record<string, string>>): readonly string[] =>
  pipe(Rec.keys(dependencies), Arr.filter(Str.startsWith(SCOPE)));

const groupNames = pipe(
  renovatePreset.packageRules,
  Arr.findFirst((rule) => "groupName" in rule && rule.groupName === GROUP),
  Option.flatMap((rule) => Option.fromNullishOr(rule.matchPackageNames)),
  Option.getOrElse((): readonly string[] => []),
  Arr.filter(Predicate.isString),
);

const sorted = Arr.sortWith((name: string) => name, Order.String);

describe("the msch group of the Renovate preset", () => {
  it("lists msch and every package of its scope in its dependencies and peerDependencies", () => {
    const expected = Arr.dedupe([
      manifest.name,
      ...scopedNames(manifest.dependencies),
      ...scopedNames(manifest.peerDependencies),
    ]);

    expect(sorted(groupNames)).toStrictEqual(sorted(expected));
  });
});

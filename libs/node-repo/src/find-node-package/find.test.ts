import { fileURLToPath } from "node:url";

import { describe, expect, it } from "@effect/vitest";
import { Option, String as Str } from "effect";

import { PACKAGE_JSON_FILE } from "#/package-json/index.ts";

import { findPackageJson, installedPackageJson, packageJsonAbove } from "./find.ts";

/** @hime5 node-repo.test.find.own-manifest */
const OWN_MANIFEST = fileURLToPath(new URL(`../../${PACKAGE_JSON_FILE}`, import.meta.url));

describe("findPackageJson", () => {
  it("finds the package.json of an installed package", () => {
    expect(
      Option.exists(
        findPackageJson("effect", import.meta.url),
        Str.endsWith(`effect/${PACKAGE_JSON_FILE}`),
      ),
    ).toBe(true);
  });

  it("returns none for a package that is not installed", () => {
    expect(Option.isNone(findPackageJson("kestrion-missing-package", import.meta.url))).toBe(true);
  });
});

describe("packageJsonAbove", () => {
  it("finds the package.json of the directory itself before its parents", () => {
    expect(packageJsonAbove(import.meta.dirname)).toStrictEqual(Option.some(OWN_MANIFEST));
  });

  it("returns none above the file system root", () => {
    expect(Option.isNone(packageJsonAbove("/kestrion-missing-directory"))).toBe(true);
  });
});

describe("installedPackageJson", () => {
  it("finds a package installed above a directory", () => {
    expect(
      Option.exists(
        installedPackageJson("effect", import.meta.dirname),
        Str.endsWith(`effect/${PACKAGE_JSON_FILE}`),
      ),
    ).toBe(true);
  });
});

import { Option } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { assetOf, executableOf, targetOf } from "./target.ts";

describe("target", () => {
  test("maps each supported host to its npm target", () => {
    expect(targetOf("linux", "x64")).toStrictEqual(Option.some("linux-x64-gnu"));
    expect(targetOf("darwin", "arm64")).toStrictEqual(Option.some("darwin-arm64"));
    expect(targetOf("win32", "x64")).toStrictEqual(Option.some("win32-x64-msvc"));
    expect(targetOf("darwin", "x64")).toStrictEqual(Option.none());
  });

  test("names the files that msch publishes and the release assets", () => {
    expect(executableOf("linux-x64-gnu")).toBe("veltrion.linux-x64-gnu");
    expect(executableOf("win32-x64-msvc")).toBe("veltrion.win32-x64-msvc.exe");
    expect(assetOf("darwin-arm64")).toBe("veltrion-darwin-arm64");
    expect(assetOf("win32-x64-msvc")).toBe("veltrion-win32-x64-msvc.exe");
  });
});

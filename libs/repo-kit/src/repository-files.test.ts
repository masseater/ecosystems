import { NODE_MODULES_DIRECTORY } from "@r_masseater/glossary";
import { expect, test } from "vite-plus/test";

import { RepositoryFiles, cacheDirectoryOf } from "./repository-files.ts";

test("cacheDirectoryOf places tool cache directories under node_modules/.cache", () => {
  expect(cacheDirectoryOf("msch")).toStrictEqual([NODE_MODULES_DIRECTORY, ".cache", "msch"]);
  expect(RepositoryFiles.key).toBe("@r_masseater/repo-kit/repository-files/RepositoryFiles");
});

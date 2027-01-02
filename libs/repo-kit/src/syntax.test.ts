import { expect, test } from "vite-plus/test";

import { packageOf, uniqueByKey, uniqueByReference } from "./syntax.ts";

test("dedupes by reference and by key", () => {
  const first = { key: "a", value: 1 };
  const second = { key: "a", value: 2 };
  const third = { key: "b", value: 3 };

  expect({
    byReference: uniqueByReference([first, second, first]),
    equalByValue: uniqueByReference([{ key: "a" }, { key: "a" }]),
    emptyReference: uniqueByReference([]),
    byKey: uniqueByKey((item: { readonly key: string }) => item.key)([first, second, third]),
    emptyKey: uniqueByKey((item: { readonly key: string }) => item.key)([]),
  }).toStrictEqual({
    byReference: [first, second],
    equalByValue: [{ key: "a" }, { key: "a" }],
    emptyReference: [],
    byKey: [first, third],
    emptyKey: [],
  });
});

test("reads the package name from a file path", () => {
  expect({
    scoped: packageOf("C:/repo/node_modules/@scope/tool/index.d.ts"),
    plain: packageOf("C:/repo/node_modules/tool/index.d.ts"),
    pnpm: packageOf("C:/repo/node_modules/.pnpm/tool@1.0.0/node_modules/tool/index.d.ts"),
    relative: packageOf("node_modules/tool/index.d.ts"),
    relativeScoped: packageOf("node_modules/@scope/tool/index.d.ts"),
  }).toStrictEqual({
    scoped: "@scope/tool",
    plain: "tool",
    pnpm: "tool",
    relative: "tool",
    relativeScoped: "@scope/tool",
  });
});

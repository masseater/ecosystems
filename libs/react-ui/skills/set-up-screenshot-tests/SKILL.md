---
name: set-up-screenshot-tests
description: Use when a Vite+ workspace needs Vitest browser tests that compare screenshots of React components with toMatchScreenshot and the screenshots must come out the same on every Linux machine and in CI, with browserTest from @r_masseater/react-ui/browser-test/vite. Covers the packages and the Chrome install it needs, merging it with the workspace's own Vitest settings, a test that renders a component and waits for its fonts, and updating the stored screenshots. Not for unit tests in Node.js or happy-dom, or end-to-end tests of a running site.
---

# set-up-screenshot-tests

`browserTest({ width, height })` returns a Vite config whose `test` section runs Vitest in headless Chrome through Playwright, with fonts pinned to DejaVu and a pixel comparison that tolerates 0.2% of mismatched pixels. Merge it into the workspace config, write tests that draw a component and call `toMatchScreenshot`, and store the screenshots it writes.

## Setup

```sh
vp add -D @r_masseater/react-ui @vitest/browser-playwright playwright dejavu-fonts-ttf effect react react-dom
vp exec playwright install chrome
```

- The provider launches the `chrome` channel, which is Google Chrome, not the Chromium build that Playwright downloads by default. Install Chrome where it is missing; GitHub-hosted runners already have it.
- `dejavu-fonts-ttf` holds the fonts. The config resolves it when it loads, so it fails to load without the package.

```ts
import { browserTest } from "@r_masseater/react-ui/browser-test/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, mergeConfig } from "vite-plus";

export default defineConfig(
  mergeConfig(browserTest({ width: 800, height: 600 }), {
    plugins: [tailwindcss()],
    test: { include: ["src/**/*.screen.test.tsx"] },
  }),
);
```

What `browserTest` sets:

- `test.browser`: enabled, headless, one `chromium` instance through the Playwright provider on the `chrome` channel, and the given viewport.
- Chrome's environment: `FONTCONFIG_FILE` points at the package's fontconfig file, which finds the DejaVu fonts next to the package or through `XDG_DATA_HOME`, so `sans-serif`, `serif` and `monospace` resolve to DejaVu Sans, DejaVu Serif and DejaVu Sans Mono, with antialiasing on and hinting, subpixel rendering and embedded bitmaps off. Fontconfig is how Chrome finds fonts on Linux, so the fonts are fixed on Linux only.
- `toMatchScreenshot` compares with pixelmatch and allows a mismatched pixel ratio of 0.002.
- `test.api.port` is `0`, so several workspaces can run their browser tests at the same time.

Because `test.browser` applies to every test the config includes, keep Node.js unit tests out of its `include`, for example in a separate workspace for screenshots.

## Core Patterns

### Draw a component and compare it

```tsx
import { Button } from "@r_masseater/react-ui/button";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import styles from "./app.css?inline";

it("draws the save button", async () => {
  const style = document.createElement("style");
  style.textContent = styles;
  document.head.append(style);
  const host = document.createElement("div");
  host.dataset["testid"] = "save-button";
  host.style.display = "inline-block";
  document.body.append(host);
  const root = createRoot(host);
  root.render(<Button>Save</Button>);

  const drawn = page.getByTestId("save-button");
  await expect.element(drawn).toBeVisible();
  await document.fonts.ready;
  await expect(drawn).toMatchScreenshot("save-button");

  root.unmount();
  host.remove();
  style.remove();
});
```

- Importing the app stylesheet with `?inline` runs it through the Vite plugins (Tailwind here) and gives the CSS text to inject.
- `display: inline-block` on the host makes the screenshot as large as the component, not as wide as the viewport.
- Wait for `document.fonts.ready` after the element is visible. Web fonts such as Roboto Flex from the shared stylesheet load late, and a screenshot taken before them differs from the next run.

### Store and update the screenshots

The first run writes each screenshot under `__screenshots__` next to the test, with the browser and platform in the file name, and later runs compare against it. After an intended change of look, run `vp test run --update` in the workspace and commit the new screenshots with the change. Make and update them on Linux, the platform where the fonts are pinned, which is also the CI platform.

## Common Mistakes

### HIGH: Spreading the config instead of merging it

Wrong:

```ts
export default defineConfig({
  ...browserTest({ width: 800, height: 600 }),
  test: { include: ["src/**/*.screen.test.tsx"] },
});
```

The workspace's `test` object replaces the one from `browserTest`, so the browser, the fonts and the comparison settings are gone, and the tests run in Node.js without a `document`. Use `mergeConfig(browserTest(...), { ... })`, which merges nested settings.

### HIGH: Missing Chrome or the font package

Without `dejavu-fonts-ttf` the config fails to load because it cannot resolve the font files. Without Google Chrome the provider cannot launch the `chrome` channel. Install both as in Setup.

### MEDIUM: Taking the screenshot before fonts load

A screenshot taken before `document.fonts.ready` resolves can show fallback glyphs and fail on the next run. Await it right before `toMatchScreenshot`.

## Completion

- `vp test run` in the workspace starts headless Chrome and the first run writes the screenshots.
- A second run passes without `--update`.
- Changing a class of the drawn component makes the next run fail with a screenshot difference.

## 出典

- [browserTest](../../src/browser-test-vite.ts)
- [the fontconfig file](../../src/browser-test-fonts.conf)

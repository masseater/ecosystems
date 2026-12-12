import { browserTest } from "@r_masseater/react-ui/browser-test/vite";
import { lapse } from "@r_masseater/workers-otel/lapse";
import tailwindcss from "@tailwindcss/vite";
import { Option } from "effect";
import { defineConfig } from "vite-plus";

/** @hime5 ui-gallery.vite-config.base */
const base = browserTest({ width: 800, height: 900 });

/** @hime5 ui-gallery.vite-config.browser */
const browser = Option.fromNullishOr(base.test).pipe(
  Option.flatMap((test) => Option.fromNullishOr(test.browser)),
  Option.getOrElse(() => ({})),
);

/** @hime5 ui-gallery.vite-config.browser-expect */
const browserExpect = Option.fromNullishOr(base.test).pipe(
  Option.flatMap((test) => Option.fromNullishOr(test.browser)),
  Option.flatMap((config) => Option.fromNullishOr(config.expect)),
  Option.getOrElse(() => ({})),
);

/** @hime5 ui-gallery.vite-config.to-match-screenshot */
const toMatchScreenshot = Option.fromNullishOr(base.test).pipe(
  Option.flatMap((test) => Option.fromNullishOr(test.browser)),
  Option.flatMap((config) => Option.fromNullishOr(config.expect)),
  Option.flatMap((config) => Option.fromNullishOr(config.toMatchScreenshot)),
  Option.getOrElse(() => ({})),
);

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    browser: {
      ...browser,
      expect: {
        ...browserExpect,
        toMatchScreenshot: {
          ...toMatchScreenshot,
          resolveScreenshotPath: ({
            arg,
            browserName,
            ext,
            platform,
            root,
            screenshotDirectory,
            testFileDirectory,
          }) =>
            `${root}/${testFileDirectory}/${screenshotDirectory}/gallery.test.ts/${arg}-${browserName}-${platform}${ext}`,
        },
      },
    },
  },
  plugins: [lapse(), tailwindcss()],
});

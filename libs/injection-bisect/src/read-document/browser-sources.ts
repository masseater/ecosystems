import tesseract from "tesseract.js/package.json" with { type: "json" };

/** @hime5 injection-bisect.browser-sources.npm-cdn */
const NPM_CDN = "https://cdn.jsdelivr.net/npm/";

/** @hime5 injection-bisect.browser-sources.browser-sources */
const BROWSER_SOURCES = {
  script: [
    "'wasm-unsafe-eval'",
    `${NPM_CDN}tesseract.js@v${tesseract.version}/dist/`,
    `${NPM_CDN}tesseract.js-core@v${tesseract.version}/`,
  ],
  worker: ["blob:"],
  connect: ["https://openrouter.ai", `${NPM_CDN}@tesseract.js-data/`],
} as const;

export const browserSources = (): typeof BROWSER_SOURCES => BROWSER_SOURCES;

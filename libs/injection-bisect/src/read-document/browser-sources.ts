import tesseract from "tesseract.js/package.json" with { type: "json" };

/**
 * CDN that tesseract.js loads its worker, core and language data from in a browser.
 * @hime5 injection-bisect.browser-sources.npm-cdn
 */
const NPM_CDN = "https://cdn.jsdelivr.net/npm/";

/**
 * Sources a page must allow in its Content Security Policy, per directive, so OCR and the
 * OpenRouter calls run in the browser.
 * @hime5 injection-bisect.browser-sources.browser-sources
 */
export const BROWSER_SOURCES = {
  script: [
    "'wasm-unsafe-eval'",
    `${NPM_CDN}tesseract.js@v${tesseract.version}/dist/`,
    `${NPM_CDN}tesseract.js-core@v${tesseract.version}/`,
  ],
  worker: ["blob:"],
  connect: ["https://openrouter.ai", `${NPM_CDN}@tesseract.js-data/`],
} as const;

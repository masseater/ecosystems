/** @hime5 intent-book.asset-paths.asset-directory Folder of the built site holding its own stylesheet, script and search index, named so it cannot clash with a book. */
export const ASSET_DIRECTORY = "_intent-book";

/** @hime5 intent-book.asset-paths.style-path Where the site's combined stylesheet is written. */
export const STYLE_PATH = `${ASSET_DIRECTORY}/book.css`;

/** @hime5 intent-book.asset-paths.script-path Where the site's client-side script is written. */
export const SCRIPT_PATH = `${ASSET_DIRECTORY}/book.js`;

/** @hime5 intent-book.asset-paths.index-path Where the search entries read by the site's search dialog are written. */
export const INDEX_PATH = `${ASSET_DIRECTORY}/search.json`;

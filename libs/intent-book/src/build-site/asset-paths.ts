/**
 * Folder of the built site holding its own stylesheet, script and search index, named so it cannot
 * clash with a book.
 * @hime5 intent-book.asset-paths.asset-directory
 */
export const ASSET_DIRECTORY = "_intent-book";

/**
 * Where the site's combined stylesheet is written.
 * @hime5 intent-book.asset-paths.style-path
 */
export const STYLE_PATH = `${ASSET_DIRECTORY}/book.css`;

/**
 * Where the site's client-side script is written.
 * @hime5 intent-book.asset-paths.script-path
 */
export const SCRIPT_PATH = `${ASSET_DIRECTORY}/book.js`;

/**
 * Where the search entries read by the site's search dialog are written.
 * @hime5 intent-book.asset-paths.index-path
 */
export const INDEX_PATH = `${ASSET_DIRECTORY}/search.json`;

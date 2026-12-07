import { Array as Arr, pipe } from "effect";

import type { SiteFile } from "#/site-file.ts";

import { SCRIPT_PATH, STYLE_PATH } from "./asset-paths.ts";
import { SCRIPT } from "./assets-script.ts";
import { BASE_STYLES } from "./assets-styles-1.ts";
import { COMPONENT_STYLES } from "./assets-styles-2.ts";
import { PAGE_STYLES } from "./assets-styles-3.ts";

/**
 * Joins the style sheet parts into one stylesheet file.
 * @hime5 intent-book.assets.style-separator
 */
const STYLE_SEPARATOR = "\n";

/**
 * Stylesheet and script files written once for the whole site.
 * @hime5 intent-book.assets.asset-files
 */
export const ASSET_FILES: readonly SiteFile[] = [
  {
    path: STYLE_PATH,
    content: pipe([BASE_STYLES, COMPONENT_STYLES, PAGE_STYLES], Arr.join(STYLE_SEPARATOR)),
  },
  { path: SCRIPT_PATH, content: SCRIPT },
];

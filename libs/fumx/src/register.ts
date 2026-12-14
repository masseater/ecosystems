import { registerContentImport } from "@r_masseater/node-repo/mapped-import/node";

import { fumxContent } from "./content.ts";

/** @hime5 fumx.register.content */
export const content = fumxContent;

registerContentImport(content, import.meta.url);

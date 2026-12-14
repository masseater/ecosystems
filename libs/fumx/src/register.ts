import { registerContentImport } from "@r_masseater/node-repo/mapped-import/node";

import { fumxContent } from "./content.ts";

export const content = fumxContent;

registerContentImport(content, import.meta.url);

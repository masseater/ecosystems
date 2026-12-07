import { cacheDirectoryOf } from "@r_masseater/repo-kit/repository-files";

import { TOOL_NAME } from "#/shared/lib/tool-name.ts";

export const TOOL_CACHE = cacheDirectoryOf(TOOL_NAME);

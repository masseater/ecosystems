import { useAtomValue } from "@effect/atom-react";
import type { Option } from "effect";

import type { Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { rangeAtom } from "#/select-range/index.ts";
import type { Range } from "#/select-range/index.ts";

export const useOpened = (): Option.Option<Opened> => useAtomValue(openedAtom);

export const useRange = (): Option.Option<Range> => useAtomValue(rangeAtom);

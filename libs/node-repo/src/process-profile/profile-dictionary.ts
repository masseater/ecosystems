import type { Runtime } from "node:inspector";

import { Array as Arr, Predicate, pipe } from "effect";
import type { Tracer } from "effect";

/** @hime5 node-repo.process-profile.no-entry */
const NO_ENTRY = 0;

/** @hime5 node-repo.process-profile.zero-key */
const ZERO_KEY = "";

/** @hime5 node-repo.process-profile.source-position-base */
const SOURCE_POSITION_BASE = 1;

/**
 * @hime5 node-repo.process-profile.empty-entry
 * @internal
 */
export type EmptyEntry = Readonly<Record<string, never>>;

/**
 * @hime5 node-repo.process-profile.function-entry
 * @internal
 */
export interface FunctionEntry {
  readonly nameStrindex: number;
  readonly filenameStrindex: number;
  readonly startLine: number;
}

/**
 * @hime5 node-repo.process-profile.line-entry
 * @internal
 */
export interface LineEntry {
  readonly functionIndex: number;
  readonly line: number;
  readonly column: number;
}

/**
 * @hime5 node-repo.process-profile.location-entry
 * @internal
 */
export interface LocationEntry {
  readonly lines: readonly LineEntry[];
}

/**
 * @hime5 node-repo.process-profile.stack-entry
 * @internal
 */
export interface StackEntry {
  readonly locationIndices: readonly number[];
}

/**
 * @hime5 node-repo.process-profile.link-entry
 * @internal
 */
export interface LinkEntry {
  readonly traceId: string;
  readonly spanId: string;
}

/**
 * @hime5 node-repo.process-profile.dictionary
 * @internal
 */
export interface Dictionary {
  readonly mappingTable: readonly EmptyEntry[];
  readonly locationTable: readonly LocationEntry[];
  readonly functionTable: readonly FunctionEntry[];
  readonly linkTable: readonly LinkEntry[];
  readonly stringTable: readonly string[];
  readonly attributeTable: readonly EmptyEntry[];
  readonly stackTable: readonly StackEntry[];
}

/**
 * @hime5 node-repo.process-profile.profile-dictionary
 * @internal
 */
export interface ProfileDictionary {
  readonly text: (value: string) => number;
  readonly stack: (node: number, frames: () => readonly Runtime.CallFrame[]) => number;
  readonly link: (span: Tracer.AnySpan | undefined) => number;
  readonly tables: () => Dictionary;
}

interface Table<Entry> {
  readonly entries: readonly Entry[];
  readonly intern: (key: string, entry: () => Entry) => number;
}

const tableOf = <Entry>(zero: Entry): Table<Entry> => {
  const entries: Entry[] = [zero];
  const positions = new Map([[ZERO_KEY, NO_ENTRY]]);
  return {
    entries,
    intern: (key, entry) =>
      positions.getOrInsertComputed(key, () => {
        const position = entries.length;
        entries.push(entry());
        return position;
      }),
  };
};

const functionKey = (frame: Runtime.CallFrame): string =>
  `${frame.scriptId}:${String(frame.lineNumber)}:${String(frame.columnNumber)}:${frame.functionName}`;

/** @internal */
export const dictionaryOf = (): ProfileDictionary => {
  const strings = tableOf(ZERO_KEY);
  const functions = tableOf<FunctionEntry>({
    nameStrindex: NO_ENTRY,
    filenameStrindex: NO_ENTRY,
    startLine: NO_ENTRY,
  });
  const locations = tableOf<LocationEntry>({ lines: [] });
  const stacks = tableOf<StackEntry>({ locationIndices: [] });
  const links = tableOf<LinkEntry>({ traceId: ZERO_KEY, spanId: ZERO_KEY });
  const text = (value: string): number => strings.intern(value, () => value);
  const location = (frame: Runtime.CallFrame): number => {
    const line = frame.lineNumber + SOURCE_POSITION_BASE;
    const column = frame.columnNumber + SOURCE_POSITION_BASE;
    const functionIndex = functions.intern(functionKey(frame), () => ({
      nameStrindex: text(frame.functionName),
      filenameStrindex: text(frame.url),
      startLine: line,
    }));
    return locations.intern(String(functionIndex), () => ({
      lines: [{ functionIndex, line, column }],
    }));
  };
  return {
    text,
    stack: (node, frames) =>
      stacks.intern(String(node), () => ({
        locationIndices: pipe(frames(), Arr.map(location)),
      })),
    link: (span): number => {
      if (Predicate.isUndefined(span)) {
        return NO_ENTRY;
      }
      return links.intern(`${span.traceId}:${span.spanId}`, () => ({
        traceId: span.traceId,
        spanId: span.spanId,
      }));
    },
    tables: () => ({
      mappingTable: [{}],
      locationTable: locations.entries,
      functionTable: functions.entries,
      linkTable: links.entries,
      stringTable: strings.entries,
      attributeTable: [{}],
      stackTable: stacks.entries,
    }),
  };
};

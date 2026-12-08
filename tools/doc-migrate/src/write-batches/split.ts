import { Array as Arr, Option } from "effect";

import type { BatchItem } from "#/batch.ts";

const continuesFile = (batch: readonly BatchItem[], item: BatchItem): boolean =>
  Arr.last(batch).pipe(Option.exists((previous) => previous.file === item.file));

/** @internal */
export const batchesOf = (
  items: readonly BatchItem[],
  size: number,
): readonly (readonly BatchItem[])[] =>
  Arr.reduce(items, Arr.empty<readonly BatchItem[]>(), (batches, item) =>
    Arr.matchRight(batches, {
      onEmpty: () => [[item]],
      onNonEmpty: (done, batch) => {
        if (batch.length < size || continuesFile(batch, item)) {
          return Arr.append(done, Arr.append(batch, item));
        }
        return Arr.append(batches, [item]);
      },
    }),
  );

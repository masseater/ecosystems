import { Array as Arr, Option, Order, Record as Rec, String as Str, pipe } from "effect";

/** Orders record entries alphabetically by their key. */
const byKey = Order.mapInput(Str.Order, ([key]: readonly [string, unknown]) => key);

/** Builds a record whose keys are in alphabetical order, so output built from it is stable. */
export const sortedRecord = <Value>(
  entries: readonly (readonly [string, Value])[],
): Readonly<Record<string, Value>> => Rec.fromEntries(Arr.sort(entries, byKey));

/**
 * Offset from a head to the first item after it.
 * @hime5 lint-host.collections.next
 */
const NEXT = 1;

/** A heading item together with the items that follow it until the next closing item. */
export interface Grouped<Head, Item> {
  readonly head: Head;
  readonly items: readonly Item[];
}

/**
 * Splits a flat sequence into sections, each starting at an item recognized as a head and running
 * until an item that closes it.
 */
export const groupedUnder =
  <Item, Head>(asHead: (item: Item) => Option.Option<Head>) =>
  (closes: (head: Head, item: Item) => boolean) =>
  (items: readonly Item[]): readonly Grouped<Head, Item>[] =>
    pipe(
      items,
      Arr.flatMap((item, index) =>
        pipe(
          asHead(item),
          Option.map((head): Grouped<Head, Item> => ({
            head,
            items: pipe(
              items,
              Arr.drop(index + NEXT),
              Arr.takeWhile((next) => !closes(head, next)),
            ),
          })),
          Option.toArray,
        ),
      ),
    );

/** Lists a node's parents from the nearest up to the root, given a way to find each parent. */
export const ancestorsBy =
  <Node>(parentOf: (node: Node) => Option.Option<Node>) =>
  (node: Node): readonly Node[] =>
    Arr.unfold(parentOf(node), (current) =>
      pipe(
        current,
        Option.map((found) => [found, parentOf(found)] as const),
      ),
    );

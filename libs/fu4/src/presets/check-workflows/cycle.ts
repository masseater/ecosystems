import { Array as Arr, Option, pipe } from "effect";

/** Visit state of a node in the depth-first search for a loop. */
type Status = "new" | "active" | "finished";

/** Link from one node to another that closes a loop. */
type Edge = readonly [number, number];

/** Directed graph given as the list of nodes each node points to, indexed by node number. */
export type Graph = readonly (readonly number[])[];

/**
 * A loop found in the graph, with a node on it, its members and the next member after each one, so
 * the loop can be printed.
 */
export interface Cycle {
  readonly from: number;
  readonly members: readonly number[];
  readonly next: (node: number) => number;
}

/**
 * Mutually recursive steps of the depth-first search, kept in one object so they can call each
 * other.
 */
interface Search {
  readonly visit: (from: number) => Option.Option<Edge>;
  readonly edge: (from: number, to: number) => Option.Option<Edge>;
  readonly collect: (from: number) => boolean;
}

/** Nodes a node points to, or none when the node is outside the graph. */
const targetsIn =
  (graph: Graph) =>
  (from: number): readonly number[] =>
    Option.getOrElse(Arr.get(graph, from), () => []);

/**
 * Finds the first loop reachable from the nodes in the given order, such as jobs whose needs depend
 * on each other.
 */
export const findCycle =
  (graph: Graph) =>
  (order: readonly number[]): Option.Option<Cycle> => {
    const status: Status[] = pipe(
      graph,
      Arr.map((): Status => "new"),
    );
    const edges = new Map<number, number>();
    const targets = targetsIn(graph);
    const search: Search = {
      visit: (from) => {
        status[from] = "active";
        const found = Arr.findFirst(targets(from), (to) => search.edge(from, to));
        status[from] = Option.match(found, { onNone: () => "finished", onSome: () => "active" });
        return found;
      },
      edge: (from, to) => {
        if (status[to] === "new") {
          return search.visit(to);
        }
        return Option.liftPredicate([from, to] as const, () => status[to] === "active");
      },
      collect: (from) =>
        Arr.some(targets(from), (to) => {
          edges.set(from, to);
          const closed = status[to] === "active" && (edges.has(to) || search.collect(to));
          if (!closed) {
            edges.delete(from);
          }
          return closed;
        }),
    };
    return pipe(
      order,
      Arr.findFirst((node) => search.edge(node, node)),
      Option.map(([from, to]): Cycle => {
        edges.set(from, to);
        search.collect(to);
        return { from, members: [...edges.keys()], next: (node) => edges.get(node) ?? from };
      }),
    );
  };

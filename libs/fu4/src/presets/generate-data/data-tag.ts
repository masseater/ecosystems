import { String as Str } from "effect";
import { Tag } from "liquidjs";
import type { Context, Emitter, Liquid } from "liquidjs";

/** Reads the text a data path in the GitHub docs sources stands for. */
export type Resolve = (path: string) => Promise<string>;

/** What Liquid accepts as a custom tag implementation when registering it. */
export type TagDefinition =
  Parameters<Liquid["registerTag"]> extends readonly [string, infer Definition]
    ? Definition
    : never;

/**
 * Liquid tag that replaces a data reference in the GitHub docs sources with the text it resolves
 * to.
 */
export const dataTag = (resolve: Resolve): TagDefinition =>
  class Data extends Tag {
    public *render(_context: Context, emitter: Emitter): Generator<unknown, void, unknown> {
      const text: unknown = yield resolve(Str.trim(this.token.args));
      emitter.write(text);
    }
  };

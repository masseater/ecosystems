import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class CacheRootError extends taggedError<
  CacheRootError,
  { readonly brand: unique symbol }
>()("CacheRootError", { message: Schema.String }) {}

/** @hime5 node-repo.cache-root.directory-name */
export const CACHE_DIRECTORY_NAME = ".cache";

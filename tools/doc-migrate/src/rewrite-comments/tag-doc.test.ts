import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { rewrittenDoc } from "./tag-doc.ts";

describe("rewrittenDoc", () => {
  const rewrite = rewrittenDoc("hime5");

  it("moves the prose of a value into its concept tag on one line", () => {
    expect(
      rewrite("/**\n * The modes a theme\n * can take.\n * @hime5 theme.mode\n */"),
    ).toStrictEqual(Option.some("/** @hime5 theme.mode The modes a theme can take. */"));
  });

  it("keeps a description already written after the id and the internal tag", () => {
    expect(rewrite("/**\n * @internal\n * @hime5 a.b What b means.\n */")).toStrictEqual(
      Option.some("/** @hime5 a.b What b means. @internal */"),
    );
  });

  it("leaves a block it already wrote as it is", () => {
    const written = "/** @hime5 a.b What b means. @internal */";

    expect(rewrite(written)).toStrictEqual(Option.some(written));
  });

  it("quotes words that start with an at sign", () => {
    expect(
      rewrite("/**\n * Scope of @r_masseater packages.\n * @hime5 a.scope\n */"),
    ).toStrictEqual(Option.some("/** @hime5 a.scope Scope of `@r_masseater` packages. */"));
  });

  it("keeps only the internal tag of a definition without a concept", () => {
    expect(rewrite("/**\n * Reads a file.\n * @internal\n */")).toStrictEqual(
      Option.some("/** @internal */"),
    );
  });

  it("keeps the stability tag the Effect language service reads", () => {
    expect(rewrite("/**\n * Security headers.\n * @stability experimental\n */")).toStrictEqual(
      Option.some("/** @stability experimental */"),
    );
  });

  it("deletes prose and other tags", () => {
    expect(rewrite("/** Reads a file. */")).toStrictEqual(Option.none());
    expect(rewrite("/** @see elsewhere */")).toStrictEqual(Option.none());
  });
});

import { createLinter } from "textlint";
import { describe, expect, test } from "vite-plus/test";

import { readingsFrom } from "#/lint-markdown.test.fixture.ts";

import { noKotoGaDekiru } from "./no-koto-ga-dekiru.ts";

const textsOf = readingsFrom(createLinter, noKotoGaDekiru, ({ message }) => message);

/** @hime5 textlint-rule-preset-ja.test.no-koto-ga-dekiru.flagged */
const FLAGGED = [
  ["設定で対象を絞ることができる。\n"],
  ["この値は使うことができない。\n"],
  ["証明書を置き換えることができます。\n"],
  ["タグはパス単位で割り当てることができ、`<name>` も使える。\n"],
  ["友人には理解させることができなかった。\n"],
  ["値を読み取ることが出来る。\n"],
  ["対象を**絞ること**ができる。\n"],
  ["設定を足す（対象を絞ることができる）。\n"],
  ["## 対象を絞ることができる\n"],
  ["- 対象を絞ることができる\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-koto-ga-dekiru.allowed */
const ALLOWED = [
  ["設定で対象を絞れる。\n"],
  ["設定で対象を確認することができる。\n"],
  ["同じことができる。\n"],
  ["知ることでできる範囲が広がる。\n"],
  ["もうそれを省くことはできない。\n"],
  ["端末どうしで直接つなぐこともできる。\n"],
  ["「絞ることができる」とは書かない。\n"],
  ["`絞ることができる` を探す。\n"],
  ["> 対象を絞ることができる。\n"],
] as const;

describe("no-koto-ga-dekiru", () => {
  test.each(FLAGGED)("flags %j", (text) =>
    expect(textsOf(text)).resolves.toStrictEqual([expect.stringContaining("可能の形")]),
  );

  test.each(ALLOWED)("leaves %j alone", (text) => expect(textsOf(text)).resolves.toStrictEqual([]));
});

import { Option } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { groupOf, groupsOf } from "./match-groups.ts";

/**
 * Pattern with named key and value groups that the group extraction tests match against.
 * @hime5 node-repo.test.match-groups.pair
 */
const PAIR = /(?<key>\w+)=(?<value>\w+)/u;

describe("groupsOf", () => {
  test("合った文字列の名前付きグループを返す", () => {
    expect(Option.map(groupsOf(PAIR)("key=value"), ({ value }) => value)).toStrictEqual(
      Option.some("value"),
    );
  });

  test("合わない文字列は None になる", () => {
    expect(groupsOf(PAIR)("nothing")).toStrictEqual(Option.none());
  });
});

describe("groupOf", () => {
  test("名前のグループを取り出す", () => {
    expect(groupOf("value")(PAIR.exec("key=value"))).toStrictEqual(Option.some("value"));
  });

  test("合わなかったときや無いグループは None になる", () => {
    expect(groupOf("value")(PAIR.exec("nothing"))).toStrictEqual(Option.none());
    expect(groupOf("other")(PAIR.exec("key=value"))).toStrictEqual(Option.none());
  });
});

import { describe, expect, it } from "@effect/vitest";
import { Array as Arr } from "effect";

import { distinctInOrder } from "./render.ts";

/** @hime5 node-repo.test.findings.distinct.many */
const MANY = 20_000;

/** @hime5 node-repo.test.findings.distinct.finding */
const FINDING = { rule: "name", file: "notes.ts", line: 2, column: 7, message: "Name it." };

describe("distinctInOrder", () => {
  it("keeps one of the findings that say the same, in the order of their places", () => {
    const earlier = { ...FINDING, line: 1 };
    const longer = { ...FINDING, length: 5 };

    expect(distinctInOrder([FINDING, longer, earlier, FINDING])).toStrictEqual([earlier, FINDING]);
  });

  it("gives the same list whatever order the findings come in", () => {
    const findings = [
      { ...FINDING, line: 1 },
      { ...FINDING, message: "Avoid it." },
      FINDING,
      { ...FINDING, rule: "spell" },
    ];
    const longer = { ...FINDING, length: 5 };
    const quoted = { ...longer, excerpt: "const it = 1;" };
    const reported = [longer, quoted, ...findings];

    expect(distinctInOrder(reported)).toStrictEqual(findings);
    expect(distinctInOrder(Arr.reverse(reported))).toStrictEqual(findings);
  });

  it("takes time that grows with the number of findings", () => {
    const findings = Arr.makeBy(MANY, (index) => ({ ...FINDING, line: index + FINDING.line }));

    expect(distinctInOrder([...findings, ...findings])).toStrictEqual(findings);
  });
});

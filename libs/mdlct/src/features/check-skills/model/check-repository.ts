import { Array as Arr, Effect, Order, pipe } from "effect";

import { readRepository } from "#/entities/skill/index.ts";

import { checkSkill } from "./check-skill.ts";
import type { Finding } from "./finding.ts";

const byPlace = Order.combine(
  Order.mapInput(Order.String, (finding: Finding) => finding.file),
  Order.mapInput(Order.Number, (finding: Finding) => finding.line),
);

/** @internal */
export const checkRepository = Effect.fn("checkRepository")(function* checkRepository(
  root: string,
) {
  const { skills, repository } = yield* readRepository(root);
  return pipe(
    skills,
    Arr.flatMap((skill) => checkSkill(skill, repository)),
    Arr.sortWith((finding) => finding, byPlace),
  );
});

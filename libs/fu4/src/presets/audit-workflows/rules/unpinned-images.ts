import { Array as Arr, Option, pipe } from "effect";

import { dockerLocation } from "#/presets/audit-workflows/action.ts";
import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { literalItems } from "#/presets/audit-workflows/common.ts";
import {
  at,
  confidence,
  finding,
  persona,
  severity,
  SEVERITY,
} from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import type { MatrixView } from "#/presets/audit-workflows/step.ts";
import { stepLocation, stepsOf } from "#/presets/audit-workflows/workflow-steps.ts";
import { jobLocation, matrixOf } from "#/presets/audit-workflows/workflow.ts";

import { candidatesOf } from "./unpinned-images-candidates.ts";
import type { ImageAt } from "./unpinned-images-candidates.ts";

/**
 * Identifier and summary of the audit for container images referenced without a digest.
 * @hime5 fu4.unpinned-images.meta
 */
const meta = { ident: "unpinned-images", desc: "unpinned image references" } as const;

/**
 * Turns image references into findings with the confidence and persona their pinning deserves,
 * expanding matrix values.
 */
const classify = (images: readonly ImageAt[], matrix: Option.Option<MatrixView>): Drafts =>
  pipe(
    images,
    Arr.flatMap((entry) =>
      Arr.map(candidatesOf(matrix)(entry), (candidate) =>
        pipe(
          finding(meta),
          severity(SEVERITY.high),
          confidence(candidate.confidence),
          persona(candidate.persona),
          at(annotated(candidate.annotation)(candidate.location)),
          at(...candidate.related),
        ),
      ),
    ),
  );

/**
 * Audit that flags job containers, services, docker steps and docker actions whose image is not
 * pinned by digest.
 * @hime5 fu4.unpinned-images.audit
 */
export const unpinnedImages: Audit = {
  ...meta,
  dockerAction: (action) => {
    const { runs } = action.model;
    if (runs.type !== "docker" || runs.image.type !== "image") {
      return [];
    }
    return classify([[runs.image.image, withKeys("image")(dockerLocation(action))]], Option.none());
  },
  normalJob: (job) => {
    const base = primary(jobLocation(job));
    const container = job.model.container.pipe(
      Option.toArray,
      Arr.map((each) => {
        if (each.type === "name") {
          return [each.image, withKeys("container")(base)] as const;
        }
        return [each.image, withKeys("container", "image")(base)] as const;
      }),
    );
    const services = pipe(
      literalItems(job.model.services),
      Arr.flatMap(([service, each]) => {
        if (each.type === "container") {
          return [[each.image, withKeys("services", service, "image")(base)] as const];
        }
        return [];
      }),
    );
    const steps = Arr.flatMap(stepsOf(job), (step) => {
      const { body } = step.model;
      if (body.type !== "uses" || body.uses.type !== "docker") {
        return [];
      }
      const { uses } = body;
      return [
        [
          { type: "literal", value: uses } as const,
          pipe(stepLocation(step), primary, withKeys("uses"), withinText(uses.raw)),
        ] as const,
      ];
    });
    return classify([...container, ...services, ...steps], matrixOf(job));
  },
};

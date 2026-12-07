import { Heading } from "@r_masseater/react-ui/heading";
import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { Labeled } from "./labeled.test.support.tsx";
import { Shot } from "./shot.test.support.tsx";

/**
 * One heading per variant with a numeric or textual count, so the screenshot shows every look.
 * @hime5 ui-gallery.test.heading-shot.samples
 */
const SAMPLES = [
  { variant: "marked", count: 12, title: "Latest" },
  { variant: "ruled", count: "3 items", title: "Categories" },
] as const;

/** Screenshot scene that shows each heading variant with its label. */
export const HeadingShot = (): ReactNode => (
  <Shot width="w-160">
    {pipe(
      SAMPLES,
      Arr.map(({ variant, count, title }) => (
        <Labeled key={variant} name={`variant="${variant}"`}>
          <Heading variant={variant} count={count}>
            {title}
          </Heading>
        </Labeled>
      )),
    )}
  </Shot>
);

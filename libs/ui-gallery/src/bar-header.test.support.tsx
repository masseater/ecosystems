import { Button } from "@r_masseater/react-ui/button";
import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

/**
 * Sample heading shown in the gallery's bar header.
 * @hime5 ui-gallery.test.bar-header.title
 */
const TITLE = "Interview notes";

/**
 * Label of the secondary outline action in the sample bar header.
 * @hime5 ui-gallery.test.bar-header.copy
 */
const COPY = "Copy";

/**
 * Label of the primary action in the sample bar header.
 * @hime5 ui-gallery.test.bar-header.save
 */
const SAVE = "Save";

/** Gallery sample of the page header laid out as a bar with a title and actions beside it. */
export const BarHeader = (): ReactNode => (
  <PageHeader layout="bar" title={TITLE}>
    <Button variant="outline" size="sm">
      {COPY}
    </Button>
    <Button size="sm">{SAVE}</Button>
  </PageHeader>
);

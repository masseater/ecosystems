import { Button } from "@r_masseater/react-ui/button";
import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

/** @hime5 ui-gallery.test.bar-header.title Sample heading shown in the gallery's bar header. */
const TITLE = "Interview notes";

/** @hime5 ui-gallery.test.bar-header.copy Label of the secondary outline action in the sample bar header. */
const COPY = "Copy";

/** @hime5 ui-gallery.test.bar-header.save Label of the primary action in the sample bar header. */
const SAVE = "Save";

export const BarHeader = (): ReactNode => (
  <PageHeader layout="bar" title={TITLE}>
    <Button variant="outline" size="sm">
      {COPY}
    </Button>
    <Button size="sm">{SAVE}</Button>
  </PageHeader>
);

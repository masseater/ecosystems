import { Button } from "@r_masseater/react-ui/button";
import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

/** @hime5 ui-gallery.test.bar-header.title */
const TITLE = "Interview notes";

/** @hime5 ui-gallery.test.bar-header.copy */
const COPY = "Copy";

/** @hime5 ui-gallery.test.bar-header.save */
const SAVE = "Save";

export const BarHeader = (): ReactNode => (
  <PageHeader layout="bar" title={TITLE}>
    <Button variant="outline" size="sm">
      {COPY}
    </Button>
    <Button size="sm">{SAVE}</Button>
  </PageHeader>
);

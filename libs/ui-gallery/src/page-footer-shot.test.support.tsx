import { PageFooter } from "@r_masseater/react-ui/page-footer";
import type { ReactNode } from "react";

import { FooterLinks } from "./footer-links.test.support.tsx";
import { Labeled } from "./labeled.test.support.tsx";
import { Shot } from "./shot.test.support.tsx";

/** @hime5 ui-gallery.test.page-footer-shot.rule Sample site tagline shown in the footer variant with a rule. */
const RULE = "Site name, what the site is";

/** @hime5 ui-gallery.test.page-footer-shot.credit Sample credit line shown in the credit footer variant. */
const CREDIT = "Illustration by someone";

export const PageFooterShot = (): ReactNode => (
  <Shot width="w-180">
    <Labeled name='variant="rule"'>
      <PageFooter variant="rule">{RULE}</PageFooter>
    </Labeled>
    <Labeled name='variant="links"'>
      <FooterLinks />
    </Labeled>
    <Labeled name='variant="credit"'>
      <PageFooter variant="credit">{CREDIT}</PageFooter>
    </Labeled>
  </Shot>
);

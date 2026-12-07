import { PageFooter } from "@r_masseater/react-ui/page-footer";
import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

/**
 * Sample destinations shown in the gallery's links footer.
 * @hime5 ui-gallery.test.footer-links.links
 */
const LINKS = [
  { href: "#a", label: "GitHub" },
  { href: "#b", label: "X" },
] as const;

/** Gallery sample of the page footer in its links variant. */
export const FooterLinks = (): ReactNode => (
  <PageFooter variant="links">
    {pipe(
      LINKS,
      Arr.map(({ href, label }) => (
        <a key={href} href={href}>
          {label}
        </a>
      )),
    )}
  </PageFooter>
);

import { PageFooter } from "@r_masseater/react-ui/page-footer";
import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

const LINKS = [
  { href: "#a", label: "GitHub" },
  { href: "#b", label: "X" },
] as const;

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

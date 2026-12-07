import type { ComponentType } from "react";

import { BadgeShot } from "./badge-shot.test.support.tsx";
import { ButtonShot } from "./button-shot.test.support.tsx";
import { HeadingShot } from "./heading-shot.test.support.tsx";
import { InputShot } from "./input-shot.test.support.tsx";
import { PageFooterShot } from "./page-footer-shot.test.support.tsx";
import { PageHeaderShot } from "./page-header-shot.test.support.tsx";
import { TableShot } from "./table-shot.test.support.tsx";

/**
 * Gallery components to screenshot, keyed by the slug of each shot.
 * @hime5 ui-gallery.test.gallery.shots
 */
export const SHOTS: Readonly<Record<string, ComponentType>> = {
  button: ButtonShot,
  badge: BadgeShot,
  heading: HeadingShot,
  "page-header": PageHeaderShot,
  "page-footer": PageFooterShot,
  table: TableShot,
  input: InputShot,
};

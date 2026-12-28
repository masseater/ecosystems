import { clock } from "@r_masseater/quinvaro";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ExternalLink } from "lucide";

import { SITE_NAMES } from "#/config/sites.ts";
import { Icon } from "#/icon.ts";
import type { Media } from "#/media-notes/media-protocol.ts";
import { pageOf } from "#/media/media.ts";

const pageLink = <Msg>(html: Html.H<Msg>, media: Media): View.Input<Msg> =>
  Option.match(pageOf(media.source), {
    onNone: () => false as const,
    onSome: (page) =>
      html.a
        .class("dsh-page-link")
        .attrs({ href: page, target: "_blank", rel: "noreferrer", "aria-label": "元のページ" })
        .children(Icon(html, ExternalLink)),
  });

/**
 * The site, title, artist and length of the opened media, with a link to its page.
 *
 * @stability experimental
 */
export const MediaMeta = <Msg>(
  html: Html.H<Msg>,
  { media, duration }: Readonly<{ media: Media; duration: number }>,
): View.Content<Msg> =>
  html.header
    .class("dsh-media-meta")
    .children(
      html.span.class("dsh-quiet").children(SITE_NAMES[media.source.site]),
      html.h1.children(media.title),
      html.span.class("dsh-quiet").children(media.artist),
      html.span.class("dsh-length").children(clock(duration)),
      pageLink(html, media),
    );

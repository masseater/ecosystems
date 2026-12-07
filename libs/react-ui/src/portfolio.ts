import { Option, Record as Rec } from "effect";

/**
 * Handle of the owner's account on X.
 * @hime5 react-ui.portfolio.x-user
 */
const xUser = "r_masseater";

/**
 * Origin of the owner's portfolio site.
 * @hime5 react-ui.portfolio.url
 */
const url = "https://masseater.dev";

/**
 * Route on the site where browsers post their spans.
 * @hime5 react-ui.portfolio.traces-path
 */
const tracesPath = "/otlp/v1/traces";

/**
 * Sections of the portfolio served by separate apps, with their full addresses.
 * @hime5 react-ui.portfolio.external-sections
 */
const externalSections: Readonly<Record<string, string>> = {
  sloppedia: `${url}/sloppedia/`,
  nikogori: `${url}/nikogori/`,
  "ai-produced": `${url}/ai-produced/`,
};

/**
 * Identity, links, sections and tracing settings of the owner's portfolio site, shared by its apps.
 * @hime5 react-ui.portfolio.site
 */
export const portfolio = {
  url,
  name: "masseater",
  xUser,
  links: [
    { label: "GitHub", href: "https://github.com/masseater" },
    { label: "X", href: `https://x.com/${xUser}` },
    { label: "Zenn", href: "https://zenn.dev/masseater" },
  ],
  sections: {
    projects: "Projects",
    blogs: "Blogs",
    slog: "Slog",
    sloppedia: "Sloppedia",
    nikogori: "Nikogori",
    "ai-produced": "AI Produced",
  },
  externalSections,
  traces: {
    path: tracesPath,
    service: "masseater-dev-web",
  },
} as const;

/** Address on the current page's origin where its spans are sent. */
export const tracesUrl = (page: string): string => new URL(portfolio.traces.path, page).href;

/** Address of a portfolio section, using its own app's address when it is served elsewhere. */
export const sectionUrl = (category: string): string =>
  Option.getOrElse(
    Rec.get(portfolio.externalSections, category),
    () => `${portfolio.url}/${category}/`,
  );

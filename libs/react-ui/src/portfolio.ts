import { Option, Record as Rec } from "effect";

/** @hime5 react-ui.portfolio.x-user */
const xUser = "r_masseater";

/** @hime5 react-ui.portfolio.url */
const url = "https://masseater.dev";

/** @hime5 react-ui.portfolio.traces-path */
const tracesPath = "/otlp/v1/traces";

/** @hime5 react-ui.portfolio.external-sections */
const externalSections: Readonly<Record<string, string>> = {
  sloppedia: `${url}/sloppedia/`,
  nikogori: `${url}/nikogori/`,
  "ai-produced": `${url}/ai-produced/`,
};

/** @hime5 react-ui.portfolio.site */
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

export const tracesUrl = (page: string): string => new URL(portfolio.traces.path, page).href;

export const sectionUrl = (category: string): string =>
  Option.getOrElse(
    Rec.get(portfolio.externalSections, category),
    () => `${portfolio.url}/${category}/`,
  );

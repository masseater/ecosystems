import { Option, Record as Rec } from "effect";

const xUser = "r_masseater";

const url = "https://masseater.dev";

const tracesPath = "/otlp/v1/traces";

const externalSections: Readonly<Record<string, string>> = {
  sloppedia: `${url}/sloppedia/`,
  nikogori: `${url}/nikogori/`,
  "ai-produced": `${url}/ai-produced/`,
};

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

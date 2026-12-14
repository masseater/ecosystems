/** @hime5 react-ui.test.skill-tasks-fixture.chips-correct */
export const CHIPS_CORRECT = `import { ScrollChipRow } from "@r_masseater/react-ui/skerm";
import type { ReactNode } from "react";

import "@r_masseater/react-ui/skerm.css";

export const CategoryChips = ({
  categories,
  current,
}: Readonly<{ categories: readonly string[]; current: string }>): ReactNode => (
  <ScrollChipRow label="Categories">
    {categories.map((category) => (
      <li key={category}>
        <a href={\`/blog/\${category}/\`} aria-current={category === current ? "page" : undefined}>
          {category}
        </a>
      </li>
    ))}
  </ScrollChipRow>
);
`;

/** @hime5 react-ui.test.skill-tasks-fixture.chips-class-only */
export const CHIPS_CLASS_ONLY = `import { ScrollChipRow } from "@r_masseater/react-ui/skerm";
import type { ReactNode } from "react";

import "@r_masseater/react-ui/skerm.css";

export const CategoryChips = ({
  categories,
  current,
}: Readonly<{ categories: readonly string[]; current: string }>): ReactNode => (
  <ScrollChipRow label="Categories">
    {categories.map((category) => (
      <li key={category}>
        <a href={\`/blog/\${category}/\`} className={category === current ? "chip chip-active" : "chip"}>
          {category}
        </a>
      </li>
    ))}
  </ScrollChipRow>
);
`;

/** @hime5 react-ui.test.skill-tasks-fixture.theme-css-correct */
export const THEME_CSS_CORRECT = `@import "@r_masseater/react-ui/styles.css";
@import "@r_masseater/react-ui/theme.css";

@custom-variant dark (&:is(.dark *));

@layer base {
  body {
    @apply bg-background text-foreground;
  }
}
`;

/** @hime5 react-ui.test.skill-tasks-fixture.theme-css-without-styles */
export const THEME_CSS_WITHOUT_STYLES = `@import "tailwindcss";
@import "@r_masseater/react-ui/theme.css";

@custom-variant dark (&:is(.dark *));

@layer base {
  body {
    @apply bg-background text-foreground;
  }
}
`;

/** @hime5 react-ui.test.skill-tasks-fixture.theme-css-without-theme */
export const THEME_CSS_WITHOUT_THEME = `@import "@r_masseater/react-ui/styles.css";

@custom-variant dark (&:is(.dark *));
`;

/** @hime5 react-ui.test.skill-tasks-fixture.theme-main-correct */
export const THEME_MAIN_CORRECT = `import { followColorScheme } from "@r_masseater/react-ui/color-scheme";

followColorScheme();
`;

/** @hime5 react-ui.test.skill-tasks-fixture.theme-main-media-only */
export const THEME_MAIN_MEDIA_ONLY = `import { cn } from "@r_masseater/react-ui/cn";

document.body.className = cn("min-h-dvh", "antialiased");
`;

/** @hime5 react-ui.test.skill-tasks-fixture.screens-correct */
export const SCREENS_CORRECT = `import { browserTest } from "@r_masseater/react-ui/browser-test/vite";
import { defineConfig, mergeConfig } from "vite-plus";

export default defineConfig(
  mergeConfig(browserTest({ width: 800, height: 600 }), {
    test: { include: ["src/**/*.screen.test.tsx"] },
  }),
);
`;

/** @hime5 react-ui.test.skill-tasks-fixture.screens-spread */
export const SCREENS_SPREAD = `import { browserTest } from "@r_masseater/react-ui/browser-test/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  ...browserTest({ width: 800, height: 600 }),
  test: { include: ["src/**/*.screen.test.tsx"] },
});
`;

/** @hime5 react-ui.test.skill-tasks-fixture.analytics-correct */
export const ANALYTICS_CORRECT = `import {
  WEB_ANALYTICS_REPORT_ORIGIN,
  WEB_ANALYTICS_SCRIPT_ORIGIN,
  beaconHeadTags,
} from "@r_masseater/react-ui/web-analytics";
import type { Plugin } from "vite-plus";

export const webAnalytics = (token: string | undefined): Plugin => ({
  name: "web-analytics",
  transformIndexHtml: () => beaconHeadTags(token),
});

export const contentSecurityPolicy = [
  "default-src 'self'",
  \`script-src 'self' \${WEB_ANALYTICS_SCRIPT_ORIGIN}\`,
  \`connect-src 'self' \${WEB_ANALYTICS_REPORT_ORIGIN}\`,
].join("; ");
`;

/** @hime5 react-ui.test.skill-tasks-fixture.analytics-script-only */
export const ANALYTICS_SCRIPT_ONLY = `import { WEB_ANALYTICS_SCRIPT_ORIGIN, beaconHeadTags } from "@r_masseater/react-ui/web-analytics";
import type { Plugin } from "vite-plus";

export const webAnalytics = (token: string | undefined): Plugin => ({
  name: "web-analytics",
  transformIndexHtml: () => beaconHeadTags(token),
});

export const contentSecurityPolicy = [
  "default-src 'self'",
  \`script-src 'self' \${WEB_ANALYTICS_SCRIPT_ORIGIN}\`,
  \`connect-src 'self' \${WEB_ANALYTICS_SCRIPT_ORIGIN}\`,
].join("; ");
`;

/** @hime5 react-ui.test.skill-tasks-fixture.stage-correct */
export const STAGE_CORRECT = `import { followPointer, releasePointer } from "@r_masseater/react-ui/pointer";
import { toWavyLetters } from "@r_masseater/react-ui/to-wavy-letters";
import type { ReactNode } from "react";

export const Hero = ({ name }: Readonly<{ name: string }>): ReactNode => {
  const letters = toWavyLetters(name);
  return (
    <section className="stage relative" onPointerMove={followPointer} onPointerLeave={releasePointer}>
      <h1 aria-label={name} className="stage-title" style={{ "--n": letters.length }}>
        {letters.map(({ key, letter, style }) => (
          <span key={key} aria-hidden="true" className="stage-letter inline-block" style={style}>
            {letter}
          </span>
        ))}
      </h1>
    </section>
  );
};
`;

/** @hime5 react-ui.test.skill-tasks-fixture.stage-without-count */
export const STAGE_WITHOUT_COUNT = `import { followPointer, releasePointer } from "@r_masseater/react-ui/pointer";
import { toWavyLetters } from "@r_masseater/react-ui/to-wavy-letters";
import type { ReactNode } from "react";

export const Hero = ({ name }: Readonly<{ name: string }>): ReactNode => (
  <section className="stage relative" onPointerMove={followPointer} onPointerLeave={releasePointer}>
    <h1 aria-label={name} className="stage-title">
      {toWavyLetters(name).map(({ key, letter, style }) => (
        <span key={key} aria-hidden="true" className="stage-letter inline-block" style={style}>
          {letter}
        </span>
      ))}
    </h1>
  </section>
);
`;

/** @hime5 react-ui.test.skill-tasks-fixture.stage-viewport-on-stage */
export const STAGE_VIEWPORT_ON_STAGE = `import { followViewportPointer, releaseStageLayers } from "@r_masseater/react-ui/pointer";
import { toWavyLetters } from "@r_masseater/react-ui/to-wavy-letters";
import type { ReactNode } from "react";

export const Hero = ({ name }: Readonly<{ name: string }>): ReactNode => {
  const letters = toWavyLetters(name);
  return (
    <section
      className="stage relative"
      onPointerMove={followViewportPointer}
      onPointerLeave={releaseStageLayers}
    >
      <h1 aria-label={name} className="stage-title" style={{ "--n": letters.length }}>
        {letters.map(({ key, letter, style }) => (
          <span key={key} aria-hidden="true" className="stage-letter inline-block" style={style}>
            {letter}
          </span>
        ))}
      </h1>
    </section>
  );
};
`;

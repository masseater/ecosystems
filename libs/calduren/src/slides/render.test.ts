import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { Slide } from "./deck.ts";
import { renderDeck, script } from "./render.ts";

const slide = (title: string, notes: string): Slide => ({
  title,
  group: Option.none<string>(),
  source: `${title}.html`,
  className: "",
  body: "",
  notes,
});

describe("render", () => {
  it("writes every slide, its notes, its sidebar entry and its overview card into one page", () => {
    const html = renderDeck({
      title: "Deck",
      css: ".slide{}",
      slides: [
        {
          ...slide("A", "<p>n</p>"),
          group: Option.some("G"),
          className: "cover",
          body: "<h1>A</h1>",
        },
      ],
    });

    expect(html).toContain('<section class="slide cover" id="slide-1" data-title="A"');
    expect(html).toContain('<div class="note"><p>n</p></div>');
    expect(html).toContain("<h2>G</h2>");
    expect(html).toContain(
      '<button class="overview-card" type="button"><small>Slide 1 · G</small><strong>A</strong></button>',
    );
  });

  it("starts with the 16:9 stage maximized and sidebar and notes collapsed until toggled", () => {
    const html = renderDeck({
      title: "Deck",
      css: "",
      slides: [slide("A", "<p>n</p>")],
    });

    expect(html).toContain(".shell { display: grid; grid-template-columns: 0 minmax(0, 1fr);");
    expect(html).toContain(
      ':root[data-sidebar="open"] .shell { grid-template-columns: var(--sidebar) minmax(0, 1fr); }',
    );
    expect(html).toContain(".notes { display: none;");
    expect(html).toContain(':root[data-notes="open"] .notes { display: block; }');
  });
});

describe("script", () => {
  it("joins the notes of every slide into one script in deck order", () => {
    const text = script({
      title: "Deck",
      css: "",
      slides: [slide("A", "<p>one &amp; two</p><p>three</p>"), slide("B", "<p>four</p>")],
    });

    expect(text).toBe("# Deck\n\n## 1. A\n\none & two\n\nthree\n\n## 2. B\n\nfour\n");
  });

  it("keeps the headings and list items of the notes apart", () => {
    const text = script({
      title: "Deck",
      css: "",
      slides: [slide("A", "<h3>first</h3><ul><li>one</li><li>two <b>x</b></li></ul>end")],
    });

    expect(text).toBe("# Deck\n\n## 1. A\n\nfirst\n\n- one\n\n- two x\n\nend\n");
  });
});

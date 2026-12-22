import { describe, expect, it } from "vite-plus/test";

import { CodeBlock } from "./blocks.ts";

describe("CodeBlock", () => {
  it("colors the tokens of a language it knows", () => {
    expect(CodeBlock("ts", "const answer = 42;").html).toBe(
      '<div class="code"><span class="code-lang">ts</span><pre><code class="language-ts"><span style="color:var(--code-token-keyword)">const</span> <span style="color:var(--code-token-constant)">answer</span> <span style="color:var(--code-token-keyword)">=</span> <span style="color:var(--code-token-constant)">42</span>;</code></pre></div>',
    );
  });

  it("escapes the code inside a colored token", () => {
    expect(CodeBlock("ts", 'const tag = "<b>";').html).toContain("&quot;&lt;b&gt;&quot;");
  });

  it("leaves a language it does not know as plain text", () => {
    expect(CodeBlock("fumx", "a < b").html).toBe(
      '<div class="code"><span class="code-lang">fumx</span><pre><code class="language-fumx">a &lt; b</code></pre></div>',
    );
  });

  it("keeps a mermaid block for the browser to draw", () => {
    expect(CodeBlock("mermaid", "graph TD; a-->b").html).toBe(
      '<div class="figure"><pre class="mermaid">graph TD; a--&gt;b</pre></div>',
    );
  });
});

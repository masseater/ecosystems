import { Record as Rec } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { EMBEDDED_VIDEO_SOURCES, contentSecurityPolicy, serverPageHeaders } from "./headers.ts";

describe("contentSecurityPolicy", () => {
  test("font を渡すと、自分のオリジンに加えてその取得元から書体を読ませる", () => {
    expect(
      contentSecurityPolicy({ script: [], style: [], font: ["https://fonts.example"] }),
    ).toContain("; font-src 'self' https://fonts.example; ");
  });

  test("font を渡さないと font-src を書かず、default-src に任せる", () => {
    expect(contentSecurityPolicy({ script: [], style: [] })).not.toContain("font-src");
  });
});

describe("contentSecurityPolicy の frame", () => {
  test("frame を渡すと、その取得元だけを frame-src に許す", () => {
    expect(
      contentSecurityPolicy({ script: [], style: [], frame: ["https://player.example"] }),
    ).toContain("; frame-src https://player.example; ");
  });

  test("frame を渡さないと frame-src を書かず、default-src に任せる", () => {
    expect(contentSecurityPolicy({ script: [], style: [] })).not.toContain("frame-src");
  });
});

describe("contentSecurityPolicy の connect", () => {
  test("connect を渡すと、その接続先を connect-src に足す", () => {
    expect(
      contentSecurityPolicy({ script: [], style: [], connect: ["https://api.example"] }),
    ).toMatch(/; connect-src 'self' \S+ https:\/\/api\.example; /u);
  });
});

describe("埋め込みのあるページ", () => {
  test("外部の動画プレイヤーを埋め込むページ用のヘッダーは COEP を付けない", () => {
    const headers = serverPageHeaders({ frame: ["https://player.example"] });

    expect(Rec.keys(headers)).not.toContain("Cross-Origin-Embedder-Policy");
    expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  });
});

describe("serverPageHeaders", () => {
  test("画像とフォントのソースを足しても COEP は credentialless のまま", () => {
    const headers = serverPageHeaders({ image: ["https://i.example"], font: ["data:"] });

    expect(headers["Content-Security-Policy"]).toContain(
      "img-src 'self' data: blob: https://i.example",
    );
    expect(headers["Content-Security-Policy"]).toContain("font-src 'self' data:");
    expect(headers["Cross-Origin-Embedder-Policy"]).toBe("credentialless");
  });

  test("YouTube と niconico の動画を埋め込むページは、そのプレイヤーとサムネイルを読み込める", () => {
    const policy = serverPageHeaders(EMBEDDED_VIDEO_SOURCES)["Content-Security-Policy"];

    expect(policy).toContain(
      "frame-src https://embed.nicovideo.jp https://www.youtube-nocookie.com",
    );
    expect(policy).toContain("https://i.ytimg.com https://nicovideo.cdn.nimg.jp");
  });

  test("style と worker を渡すと style-src と worker-src に足す", () => {
    const policy = serverPageHeaders({ style: ["'sha256-abc'"], worker: ["blob:"] })[
      "Content-Security-Policy"
    ];

    expect(policy).toContain("style-src 'self' 'sha256-abc'");
    expect(policy).toContain("worker-src 'self' blob:");
  });

  test("埋め込むフレームがあると frame-src を足し、埋め込みを妨げる COEP を外す", () => {
    const headers = serverPageHeaders({ frame: ["https://embed.example"] });

    expect(headers["Content-Security-Policy"]).toContain("frame-src https://embed.example");
    expect(Rec.has(headers, "Cross-Origin-Embedder-Policy")).toBe(false);
    expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  });
});

describe("serverPageHeaders の report", () => {
  test("report を渡すと、ブラウザの報告をその URL に送らせ、CSP 違反も同じ宛先に報告させる", () => {
    const headers = serverPageHeaders({ report: "/_reports" });

    expect(headers["Reporting-Endpoints"]).toBe('default="/_reports"');
    expect(headers["Content-Security-Policy"]).toContain("; report-to default");
  });

  test("report を渡すと、ページの取得に失敗した記録（NEL）も同じ宛先に送らせる", () => {
    const headers = serverPageHeaders({ report: "/_reports" });

    expect(headers).toMatchObject({
      "Report-To": '{"group":"default","max_age":2592000,"endpoints":[{"url":"/_reports"}]}',
      NEL: '{"report_to":"default","max_age":2592000}',
    });
  });

  test("report を渡さないと報告先を書かない", () => {
    expect(Rec.keys(serverPageHeaders({}))).not.toContain("Reporting-Endpoints");
    expect(serverPageHeaders({})["Content-Security-Policy"]).not.toContain("report-to");
  });
});

describe("serverPageHeaders の投機的プリレンダ", () => {
  test("規則のファイルをヘッダーで指し、方針にはインラインのキーワードを入れない", () => {
    const headers = serverPageHeaders({ speculationRules: "/_speculation-rules" });

    expect(headers).toHaveProperty("Speculation-Rules", '"/_speculation-rules"');
    expect(headers["Content-Security-Policy"]).not.toContain("speculation");
  });

  test("規則のないページには規則のヘッダーを付けない", () => {
    expect(serverPageHeaders({})).not.toHaveProperty("Speculation-Rules");
  });
});

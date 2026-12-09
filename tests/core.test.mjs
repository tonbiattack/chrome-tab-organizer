import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  buildActiveRules,
  compileStandardRules,
  isManagedGroupTitle,
  isSupportedUrl,
  matchRule,
  normalizeUrl,
  parseGitHubRepository,
} from "../src/tab-organizer-core.mjs";

const rawRules = JSON.parse(readFileSync(resolve(process.cwd(), "src/group-rules.json"), "utf8"));
const STANDARD_RULES = compileStandardRules(rawRules);

describe("normalizeUrl", () => {
  test("ハッシュを除去する", () => {
    expect(normalizeUrl("https://example.com/page#section1")).toBe("https://example.com/page");
  });

  test("ハッシュがなければそのまま返す", () => {
    expect(normalizeUrl("https://example.com/page")).toBe("https://example.com/page");
  });

  test("クエリパラメータはそのまま残す", () => {
    expect(normalizeUrl("https://example.com/?q=test")).toBe("https://example.com/?q=test");
  });

  test("不正なURLはそのまま返す", () => {
    expect(normalizeUrl("not-a-url")).toBe("not-a-url");
  });
});

describe("isSupportedUrl", () => {
  test.each([
    "chrome://newtab/",
    "chrome-extension://abc/popup.html",
    "edge://settings",
    "about:blank",
  ])("%s は対象外", (url) => {
    expect(isSupportedUrl(url)).toBe(false);
  });

  test("通常のWebページは対象", () => {
    expect(isSupportedUrl("https://example.com/")).toBe(true);
  });

  test("空文字や未定義は対象外", () => {
    expect(isSupportedUrl("")).toBe(false);
    expect(isSupportedUrl(undefined)).toBe(false);
  });
});

describe("matchRule", () => {
  const match = (url) => matchRule(url, STANDARD_RULES);

  test.each([
    ["https://company.atlassian.net/browse/PROJ-123", "Jira"],
    ["https://github.com/user/repo", "GitHub"],
    ["https://app.slack.com/client/T0123", "Slack"],
    ["https://www.notion.so/mypage", "Notion"],
    ["https://docs.google.com/document/d/abc", "Google"],
    ["https://calendar.google.com/calendar/r", "Calendar"],
    ["https://gemini.google.com/app", "Gemini"],
    ["https://chatgpt.com/c/session-id", "ChatGPT"],
    ["https://qiita.com/user/items/abc123", "Qiita"],
    ["https://zenn.dev/user/articles/abc123", "Zenn"],
    ["https://www.amazon.co.jp/dp/B0ABC", "Amazon"],
    ["https://www.youtube.com/watch?v=abc123", "YouTube"],
    ["https://youtu.be/abc123", "YouTube"],
    ["https://jira.mycompany.com/browse/TICKET-1", "Jira"],
    ["https://muse.ai/video/abc123", "Muse"],
    ["https://x.com/user/status/123", "X"],
    ["https://twitter.com/user/status/123", "X"],
    ["https://mail.google.com/mail/u/0/", "Gmail"],
    ["https://maps.google.com/?q=tokyo", "Google Maps"],
    ["https://claude.ai/chat/abc123", "Claude"],
    ["https://www.perplexity.ai/search/abc", "Perplexity"],
    ["https://chat.deepseek.com/a/chat/s/abc", "DeepSeek"],
    ["https://open.spotify.com/track/abc", "Spotify"],
    ["https://www.netflix.com/watch/123", "Netflix"],
    ["https://discord.com/channels/1/2", "Discord"],
    ["https://www.figma.com/file/abc", "Figma"],
    ["https://dash.cloudflare.com/abc", "Cloudflare"],
    ["https://note.com/user/n/abc", "note"],
    ["https://b.hatena.ne.jp/entry/abc", "Hatena"],
    ["https://stackoverflow.com/questions/1", "Stack Overflow"],
  ])("%s は %s に一致する", (url, name) => {
    expect(match(url)).toMatchObject({ name });
  });

  test("Google CalendarはGoogleグループに含まれない", () => {
    expect(match("https://calendar.google.com/calendar/r")).not.toMatchObject({ name: "Google" });
  });

  test("X の判定は x.com / twitter.com のホストに限定される", () => {
    expect(match("https://matrix.com/")).toBeNull();
    expect(match("https://example.com/x.com/path")).toBeNull();
  });

  test("マッチしないURLはnullを返す", () => {
    expect(match("https://example.com/")).toBeNull();
  });

  test("カスタムルールが標準ルールより先に評価される", () => {
    const rules = [
      {
        id: "custom:rule-1",
        name: "親課題A",
        color: "red",
        patterns: [/(?:\/browse\/|[?&]selectedIssue=)PROJ-101(?:[/?#&]|$)/i],
      },
      ...STANDARD_RULES,
    ];
    expect(matchRule("https://company.atlassian.net/browse/PROJ-101", rules)).toMatchObject({
      name: "親課題A",
    });
  });
});

describe("parseGitHubRepository", () => {
  test("owner/repo を抽出する", () => {
    expect(parseGitHubRepository("https://github.com/tonbiattack/chrome-tab-organizer/pull/24"))
      .toMatchObject({ owner: "tonbiattack", repo: "chrome-tab-organizer", key: "tonbiattack/chrome-tab-organizer" });
  });

  test(".git サフィックスを除く", () => {
    expect(parseGitHubRepository("https://github.com/user/repo.git"))
      .toMatchObject({ repo: "repo" });
  });

  test("リポジトリを持たないURLはnull", () => {
    expect(parseGitHubRepository("https://github.com/")).toBeNull();
    expect(parseGitHubRepository("https://github.com/explore")).toBeNull();
    expect(parseGitHubRepository("https://github.com/settings/profile")).toBeNull();
    expect(parseGitHubRepository("https://gist.github.com/user/abc")).toBeNull();
  });
});

describe("isManagedGroupTitle", () => {
  test("標準ルール名と一致するタイトルは管理対象", () => {
    expect(isManagedGroupTitle("GitHub", [], STANDARD_RULES)).toBe(true);
  });

  test("一致しないタイトルは管理対象外", () => {
    expect(isManagedGroupTitle("作業中", [], STANDARD_RULES)).toBe(false);
  });

  test("空タイトルは管理対象外", () => {
    expect(isManagedGroupTitle("", [], STANDARD_RULES)).toBe(false);
  });
});

describe("標準ルール定義", () => {
  test("各ルールにname, color, patternsが存在する", () => {
    for (const rule of STANDARD_RULES) {
      expect(rule).toHaveProperty("name");
      expect(rule).toHaveProperty("color");
      expect(rule).toHaveProperty("patterns");
      expect(rule.patterns.length).toBeGreaterThan(0);
    }
  });

  test("ルール名が重複していない", () => {
    const names = STANDARD_RULES.map((rule) => rule.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test("Chrome が許可する色だけを使う", () => {
    const allowedColors = new Set(["blue", "cyan", "green", "grey", "orange", "pink", "purple", "red", "yellow"]);
    for (const rule of STANDARD_RULES) {
      expect(allowedColors.has(rule.color)).toBe(true);
    }
  });
});

describe("buildActiveRules rule priority", () => {
  const customRules = [
    { id: "custom-1", name: "Custom", color: "red", enabled: true, patterns: ["custom.example"] },
  ];

  test("既定ではカスタムルールが標準ルールより先に並ぶ", () => {
    const activeRules = buildActiveRules({
      standardRules: STANDARD_RULES,
      customRules,
      enabledRuleNames: new Set(["GitHub"]),
      rulePriorityMode: "custom-first",
    });

    expect(activeRules.map((rule) => rule.name)).toEqual(["Custom", "GitHub"]);
  });

  test("standard-first では標準ルールが先に並ぶ", () => {
    const activeRules = buildActiveRules({
      standardRules: STANDARD_RULES,
      customRules,
      enabledRuleNames: new Set(["GitHub"]),
      rulePriorityMode: "standard-first",
    });

    expect(activeRules.map((rule) => rule.name)).toEqual(["GitHub", "Custom"]);
  });
});

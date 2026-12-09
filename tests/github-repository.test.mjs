import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  buildActiveRules,
  compileStandardRules,
  createGitHubRepositoryRule,
  matchRule,
  parseGitHubRepository,
  repositoryColor,
} from "../src/tab-organizer-core.mjs";
import {
  GITHUB_REPOSITORY_RULE_ID,
  insertGitHubRepositoryRule,
} from "../src/github-repository.mjs";

const rawRules = JSON.parse(readFileSync(resolve(process.cwd(), "src/group-rules.json"), "utf8"));
const STANDARD_RULES = compileStandardRules(rawRules);

const GITHUB_RULE = { id: "std:GitHub", name: "GitHub", patterns: [/^https:\/\/github\.com\//] };
const JIRA_RULE = { id: "std:Jira", name: "Jira", patterns: [/^https:\/\/example\.atlassian\.net\//] };

describe("insertGitHubRepositoryRule", () => {
  test("GitHub 標準ルールの直前に動的ルールを挿入する", () => {
    const rules = [JIRA_RULE, GITHUB_RULE];
    insertGitHubRepositoryRule(rules);

    expect(rules).toEqual([JIRA_RULE, createGitHubRepositoryRule(), GITHUB_RULE]);
    expect(rules[1].id).toBe(GITHUB_REPOSITORY_RULE_ID);
    expect(rules[1].name).toBe("GitHub リポジトリ");
    expect(rules[1].color).toBe("purple");
    expect(rules[1].dynamic).toBe("github-repository");
  });

  test("GitHub 標準ルールが無い場合は末尾に追加する", () => {
    const rules = [JIRA_RULE];
    insertGitHubRepositoryRule(rules);

    expect(rules).toHaveLength(2);
    expect(rules[1].id).toBe(GITHUB_REPOSITORY_RULE_ID);
  });

  test("既存ルールの並び順を保つ", () => {
    const rules = [GITHUB_RULE, JIRA_RULE];
    insertGitHubRepositoryRule(rules);

    expect(rules.map((rule) => rule.name)).toEqual(["GitHub リポジトリ", "GitHub", "Jira"]);
  });});

describe("GitHub リポジトリ単位のマッチング", () => {
  test("owner/repo 配下の URL をリポジトリ名でグループ化する", () => {
    const rule = createGitHubRepositoryRule();

    expect(matchRule("https://github.com/tonbiattack/chrome-tab-organizer/pull/33", [rule]))
      .toMatchObject({
        name: "tonbiattack/chrome-tab-organizer",
        color: repositoryColor("tonbiattack", "chrome-tab-organizer"),
      });
    expect(matchRule("https://github.com/tonbiattack/chrome-tab-organizer/issues/12", [rule]))
      .toMatchObject({ name: "tonbiattack/chrome-tab-organizer" });
    expect(matchRule("https://github.com/tonbiattack/chrome-tab-organizer", [rule]))
      .toMatchObject({ name: "tonbiattack/chrome-tab-organizer" });
  });

  test("同名リポジトリでも owner が違えば別グループになる", () => {
    const rule = createGitHubRepositoryRule();

    expect(parseGitHubRepository("https://github.com/alice/shared"))
      .toEqual({ owner: "alice", repo: "shared", key: "alice/shared" });
    expect(parseGitHubRepository("https://github.com/bob/shared"))
      .toEqual({ owner: "bob", repo: "shared", key: "bob/shared" });
    expect(matchRule("https://github.com/alice/shared", [rule]).name).toBe("alice/shared");
    expect(matchRule("https://github.com/bob/shared", [rule]).name).toBe("bob/shared");
  });

  test("予約された owner やリポジトリ外の URL は対象外", () => {
    const rule = createGitHubRepositoryRule();

    expect(matchRule("https://github.com/explore", [rule])).toBeNull();
    expect(matchRule("https://github.com/settings/profile", [rule])).toBeNull();
    expect(matchRule("https://github.com/orgs/tonbiattack/repositories", [rule])).toBeNull();
    expect(matchRule("https://gist.github.com/tonbiattack/abc", [rule])).toBeNull();
  });
});

describe("buildActiveRules の GitHub リポジトリモード", () => {
  const standardRules = [GITHUB_RULE, JIRA_RULE];

  test("repository モードでは GitHub 標準ルールの直前に動的ルールが入る", () => {
    const rules = buildActiveRules({
      standardRules,
      enabledRuleNames: new Set(["GitHub", "Jira"]),
      githubRepoGrouping: "repository",
    });

    expect(rules.map((rule) => rule.name)).toEqual(["GitHub リポジトリ", "GitHub", "Jira"]);
  });

  test("service モードでは動的ルールを追加しない", () => {
    const rules = buildActiveRules({
      standardRules,
      enabledRuleNames: new Set(["GitHub", "Jira"]),
      githubRepoGrouping: "service",
    });

    expect(rules.map((rule) => rule.name)).toEqual(["GitHub", "Jira"]);
  });

  test("カスタムルールが先頭でも GitHub 標準ルールの直前に挿入される", () => {
    const rules = buildActiveRules({
      standardRules,
      customRules: [{
        id: "rule-a",
        name: "Sprint 42",
        color: "red",
        enabled: true,
        issueKeys: [],
        docIds: [],
        patterns: ["example\\.com/42"],
      }],
      enabledRuleNames: new Set(["GitHub", "Jira"]),
      rulePriorityMode: "custom-first",
      githubRepoGrouping: "repository",
    });

    expect(rules.map((rule) => rule.name)).toEqual(["Sprint 42", "GitHub リポジトリ", "GitHub", "Jira"]);
  });

  test("compileStandardRules 経由でも動的ルールが GitHub の直前に挿入される", () => {
    const rules = buildActiveRules({
      standardRules: STANDARD_RULES,
      enabledRuleNames: new Set(STANDARD_RULES.map((rule) => rule.name)),
      githubRepoGrouping: "repository",
    });
    const githubIndex = rules.findIndex((rule) => rule.id === "std:GitHub");

    expect(githubIndex).toBeGreaterThan(0);
    expect(rules[githubIndex - 1].id).toBe(GITHUB_REPOSITORY_RULE_ID);
  });
});

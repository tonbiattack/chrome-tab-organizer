import { compileCustomRule } from "./popup-logic.mjs";

/**
 * Chrome のタブグループで利用できる色。
 */
const ALLOWED_COLORS = [
  "blue",
  "cyan",
  "green",
  "grey",
  "orange",
  "pink",
  "purple",
  "red",
  "yellow",
];

/**
 * GitHub のリポジトリグループで使う色（grey は視認性が低いため除外する）。
 */
const REPOSITORY_COLORS = ["blue", "cyan", "green", "orange", "pink", "purple", "red", "yellow"];

/**
 * 拡張が操作しない URL のプレフィックス。
 */
const UNSUPPORTED_URL_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "chrome-untrusted://",
  "edge://",
  "about:",
  "devtools://",
  "view-source:",
];

/**
 * github.com 直下でリポジトリ名と紛らわしい予約パス。
 * これらは「owner」として扱わず、リポジトリ単位のグループ対象外にする。
 */
const GITHUB_RESERVED_OWNERS = new Set([
  "about",
  "account",
  "apps",
  "billing",
  "codespaces",
  "collections",
  "contact",
  "customer-stories",
  "dashboard",
  "discussions",
  "edu",
  "enterprise",
  "events",
  "explore",
  "features",
  "git-guides",
  "issues",
  "join",
  "login",
  "logout",
  "marketplace",
  "mobile",
  "new",
  "notifications",
  "open-source",
  "organizations",
  "orgs",
  "pricing",
  "pulls",
  "readme",
  "resources",
  "search",
  "security",
  "settings",
  "signup",
  "site",
  "solutions",
  "sponsors",
  "stars",
  "team",
  "topics",
  "trending",
  "users",
  "watching",
]);

const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GITHUB_REPOSITORY_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);

const GITHUB_REPOSITORY_RULE_ID = "std:github-repository";

/**
 * URL が拡張の操作対象かどうか。
 * @param {string} url
 * @returns {boolean}
 */
function isSupportedUrl(url) {
  if (typeof url !== "string" || url.length === 0) {
    return false;
  }
  return !UNSUPPORTED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

/**
 * URL を正規化して重複判定に使う（ハッシュ除去）。
 * @param {string} url
 * @returns {string}
 */
function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * github.com/{owner}/{repo} の配下をリポジトリとして解釈する。
 * github.com のトップページや予約パス、プロフィールページは null を返す。
 * @param {string} url
 * @returns {{owner: string, repo: string, key: string}|null}
 */
function parseGitHubRepository(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (!GITHUB_HOSTS.has(parsed.hostname.toLowerCase())) {
    return null;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    return null;
  }

  const [owner, rawRepository] = segments;
  if (GITHUB_RESERVED_OWNERS.has(owner.toLowerCase())) {
    return null;
  }
  if (!GITHUB_OWNER_PATTERN.test(owner)) {
    return null;
  }

  const repo = rawRepository.replace(/\.git$/i, "");
  if (!GITHUB_REPOSITORY_PATTERN.test(repo) || repo === "." || repo === ".." ) {
    return null;
  }

  return { owner, repo, key: `${owner}/${repo}` };
}

/**
 * owner/repo から安定したグループ色を決める。
 * @param {string} owner
 * @param {string} repo
 * @returns {string}
 */
function repositoryColor(owner, repo) {
  const text = `${owner}/${repo}`.toLowerCase();
  let hash = 0;
  for (const character of text) {
    hash = (hash * 31 + character.codePointAt(0)) >>> 0;
  }
  return REPOSITORY_COLORS[hash % REPOSITORY_COLORS.length];
}

/**
 * 標準ルール定義（JSON）を RegExp 付きのルールへ変換する。
 * @param {Array<{name: string, color: string, patterns: string[]}>} rawRules
 * @returns {Array<{id: string, name: string, color: string, patterns: RegExp[], source: string}>}
 */
function compileStandardRules(rawRules) {
  return rawRules.map((rule) => ({
    id: `std:${rule.name}`,
    name: rule.name,
    color: rule.color,
    patterns: rule.patterns.map((pattern) => new RegExp(pattern, "i")),
    source: "standard",
    dynamic: null,
  }));
}

/**
 * GitHub のリポジトリ単位グループ化に使う動的ルール。
 * @returns {{id: string, name: string, color: string, patterns: RegExp[], source: string, dynamic: string}}
 */
function createGitHubRepositoryRule() {
  return {
    id: GITHUB_REPOSITORY_RULE_ID,
    name: "GitHub リポジトリ",
    color: "purple",
    patterns: [],
    source: "standard",
    dynamic: "github-repository",
  };
}

/**
 * 1 つのルールに対して URL を評価する。動的ルールはグループ名を URL から組み立てる。
 * @param {string} url
 * @param {object} rule
 * @returns {{name: string, color: string, rule: object, repository?: object}|null}
 */
function matchDynamicRule(url, rule) {
  if (rule.dynamic === "github-repository") {
    const repository = parseGitHubRepository(url);
    if (!repository) {
      return null;
    }
    return {
      name: repository.key,
      color: repositoryColor(repository.owner, repository.repo),
      rule,
      repository,
    };
  }
  return null;
}

/**
 * URL に最初に一致したルールを返す。動的ルールはグループ名と色を解決して返す。
 * @param {string} url
 * @param {object[]} rules
 * @returns {{name: string, color: string, rule?: object, repository?: object}|null}
 */
function matchRule(url, rules = []) {
  for (const rule of rules) {
    if (rule.dynamic) {
      const match = matchDynamicRule(url, rule);
      if (match) {
        return match;
      }
      continue;
    }

    if ((rule.patterns ?? []).some((pattern) => pattern.test(url))) {
      return rule;
    }
  }
  return null;
}

/**
 * 既存グループのタイトルが拡張の管理対象かどうか。
 * 静的ルールはタイトル一致、動的ルールはグループ内の全タブが同じ動的名前に一致するかで判定する。
 * @param {string} title
 * @param {Array<{url: string}>} groupTabs
 * @param {object[]} rules
 * @returns {boolean}
 */
function isManagedGroupTitle(title, groupTabs, rules = []) {
  if (!title) {
    return false;
  }

  if (rules.some((rule) => !rule.dynamic && rule.name === title)) {
    return true;
  }

  if (!groupTabs || groupTabs.length === 0) {
    return false;
  }

  return rules
    .filter((rule) => rule.dynamic)
    .some((rule) => groupTabs.every((tab) => {
      const match = matchDynamicRule(tab.url, rule);
      return Boolean(match) && match.name === title;
    }));
}

/**
 * カスタムルールを優先順位付け可能な形へ変換する。
 * @param {object[]} customRules
 * @returns {object[]}
 */
function compileCustomRules(customRules) {
  return customRules.map((rule) => ({
    ...compileCustomRule(rule),
    id: `custom:${rule.id}`,
    source: "custom",
    dynamic: null,
  }));
}

/**
 * 標準ルールをルール ID 付きで用意する。
 * @param {object[]} standardRules
 * @returns {object[]}
 */
function withStandardIds(standardRules) {
  return standardRules.map((rule) => ({
    ...rule,
    id: rule.id ?? `std:${rule.name}`,
    source: "standard",
    dynamic: rule.dynamic ?? null,
  }));
}

/**
 * 保存された並び順（ruleOrder）を適用する。
 * 未知の ID は無視し、指定のないルールは元の順序で末尾に残す。
 * @param {object[]} rules
 * @param {string[]} [ruleOrder]
 * @returns {object[]}
 */
function applyRuleOrder(rules, ruleOrder) {
  if (!Array.isArray(ruleOrder) || ruleOrder.length === 0) {
    return rules;
  }

  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const ordered = [];

  for (const id of ruleOrder) {
    const rule = byId.get(id);
    if (rule) {
      ordered.push(rule);
      byId.delete(id);
    }
  }

  for (const rule of rules) {
    if (byId.has(rule.id)) {
      ordered.push(rule);
      byId.delete(rule.id);
    }
  }

  return ordered;
}

/**
 * グループ化に使う有効ルールを優先順位順に構築する。
 * @param {object} options
 * @param {object[]} options.standardRules
 * @param {object[]} options.customRules
 * @param {Set<string>} options.enabledRuleNames
 * @param {string[]} [options.ruleOrder]
 * @param {"custom-first"|"standard-first"} [options.rulePriorityMode]
 * @param {"repository"|"service"} [options.githubRepoGrouping]
 * @returns {object[]}
 */
function buildActiveRules({
  standardRules,
  customRules = [],
  enabledRuleNames = new Set(),
  ruleOrder = [],
  rulePriorityMode = "custom-first",
  githubRepoGrouping = "service",
}) {
  const activeCustomRules = compileCustomRules(customRules.filter((rule) => rule.enabled !== false));
  const activeStandardRules = withStandardIds(standardRules)
    .filter((rule) => enabledRuleNames.has(rule.name));
  const rules = rulePriorityMode === "standard-first"
    ? [...activeStandardRules, ...activeCustomRules]
    : [...activeCustomRules, ...activeStandardRules];

  if (githubRepoGrouping === "repository") {
    insertGitHubRepositoryRule(rules);
  }

  return applyRuleOrder(rules, ruleOrder);
}

/**
 * 管理対象グループの判定に使うルール（無効化されたルールも含む）を構築する。
 * @param {object} options
 * @param {object[]} options.standardRules
 * @param {object[]} options.customRules
 * @param {string[]} [options.ruleOrder]
 * @param {"repository"|"service"} [options.githubRepoGrouping]
 * @returns {object[]}
 */
function buildManagedRules({
  standardRules,
  customRules = [],
  ruleOrder = [],
  githubRepoGrouping = "service",
}) {
  const rules = [
    ...compileCustomRules(customRules),
    ...withStandardIds(standardRules),
  ];

  if (githubRepoGrouping === "repository") {
    insertGitHubRepositoryRule(rules);
  }

  return applyRuleOrder(rules, ruleOrder);
}

/**
 * GitHub リポジトリルールを標準 GitHub ルールの直前に差し込む。
 * @param {object[]} rules
 */
function insertGitHubRepositoryRule(rules) {
  const githubIndex = rules.findIndex((rule) => rule.id === "std:GitHub" || rule.name === "GitHub");
  const repositoryRule = createGitHubRepositoryRule();
  if (githubIndex === -1) {
    rules.push(repositoryRule);
  } else {
    rules.splice(githubIndex, 0, repositoryRule);
  }
}

/**
 * ルール配列内の優先順位を返す。
 * @param {object[]} rules
 * @param {object} rule
 * @returns {number}
 */
function ruleIndex(rules, rule) {
  return rules.findIndex((item) => item.id === rule.id || item.name === rule.name);
}

export {
  ALLOWED_COLORS,
  REPOSITORY_COLORS,
  GITHUB_RESERVED_OWNERS,
  GITHUB_REPOSITORY_RULE_ID,
  isSupportedUrl,
  normalizeUrl,
  parseGitHubRepository,
  repositoryColor,
  compileStandardRules,
  createGitHubRepositoryRule,
  compileCustomRules,
  buildActiveRules,
  buildManagedRules,
  applyRuleOrder,
  matchRule,
  isManagedGroupTitle,
  ruleIndex,
};

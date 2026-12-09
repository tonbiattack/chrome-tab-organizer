import { insertGitHubRepositoryRule } from "./github-repository.mjs";
import {
  DEFAULT_AUTO_UNGROUP_MINUTES,
  normalizeAutoUngroupMinutes,
  normalizeExcludedNames,
} from "./auto-ungroup.mjs";

const STORAGE_KEYS = {
  allWindows: "allWindows",
  collapseMode: "collapseMode",
  collapseGroups: "collapseGroups",
  autoGrouping: "autoGrouping",
  autoUngroup: "autoUngroup",
  autoUngroupMinutes: "autoUngroupMinutes",
  ungroupExcludedNames: "ungroupExcludedNames",
  mergeWindows: "mergeWindows",
  githubRepoGrouping: "githubRepoGrouping",
  urlComparison: "urlComparison",
  rulePriorityMode: "rulePriorityMode",
  enabledRules: "enabledRules",
  customRules: "customRules",
};

const URL_COMPARISON_MODES = ["ignore-hash", "exact"];
const RULE_PRIORITY_MODES = ["custom-first", "standard-first"];
const GITHUB_REPO_GROUPING_MODES = ["service", "repository"];
const COLLAPSE_MODES = ["expanded", "collapsed", "preserve"];

const ALLOWED_COLORS = ["blue", "cyan", "green", "grey", "orange", "pink", "purple", "red", "yellow"];
const CUSTOM_RULES_EXPORT_VERSION = 1;
const DEFAULT_COMMAND_SHORTCUTS = {
  "remove-duplicates": "Alt+Shift+D",
  "group-by-domain": "Alt+Shift+G",
  "ungroup-all-managed": "Alt+Shift+U",
};

function getDefaultSettings(groupRules) {
  return {
    [STORAGE_KEYS.allWindows]: false,
    [STORAGE_KEYS.collapseMode]: "expanded",
    [STORAGE_KEYS.autoGrouping]: false,
    [STORAGE_KEYS.autoUngroup]: false,
    [STORAGE_KEYS.autoUngroupMinutes]: DEFAULT_AUTO_UNGROUP_MINUTES,
    [STORAGE_KEYS.ungroupExcludedNames]: [],
    [STORAGE_KEYS.mergeWindows]: false,
    [STORAGE_KEYS.githubRepoGrouping]: "service",
    [STORAGE_KEYS.urlComparison]: "ignore-hash",
    [STORAGE_KEYS.rulePriorityMode]: "custom-first",
    [STORAGE_KEYS.enabledRules]: groupRules.map((rule) => rule.name),
    [STORAGE_KEYS.customRules]: [],
  };
}

function buildEnabledRuleNames(enabledRuleNames, groupRules) {
  const validRuleNames = new Set(groupRules.map((rule) => rule.name));
  const filteredNames = (enabledRuleNames ?? []).filter((name) => validRuleNames.has(name));
  return new Set(filteredNames);
}

function resolveCollapseMode(settings) {
  const collapseMode = settings[STORAGE_KEYS.collapseMode];
  if (COLLAPSE_MODES.includes(collapseMode)) {
    return collapseMode;
  }

  // 旧バージョンの collapseGroups（真偽値）を引き継ぐ。
  if (typeof settings[STORAGE_KEYS.collapseGroups] === "boolean") {
    return settings[STORAGE_KEYS.collapseGroups] ? "collapsed" : "expanded";
  }

  return "expanded";
}

function resolvePopupSettings(settings, groupRules) {
  const rawEnabledRules = settings[STORAGE_KEYS.enabledRules];
  const enabledRuleNames = buildEnabledRuleNames(rawEnabledRules, groupRules);

  return {
    allWindows: Boolean(settings[STORAGE_KEYS.allWindows]),
    collapseMode: resolveCollapseMode(settings),
    autoGrouping: Boolean(settings[STORAGE_KEYS.autoGrouping]),
    autoUngroup: Boolean(settings[STORAGE_KEYS.autoUngroup]),
    autoUngroupMinutes: normalizeAutoUngroupMinutes(
      settings[STORAGE_KEYS.autoUngroupMinutes],
      DEFAULT_AUTO_UNGROUP_MINUTES,
    ),
    ungroupExcludedNames: normalizeExcludedNames(settings[STORAGE_KEYS.ungroupExcludedNames]),
    mergeWindows: Boolean(settings[STORAGE_KEYS.mergeWindows]),
    githubRepoGrouping: GITHUB_REPO_GROUPING_MODES.includes(settings[STORAGE_KEYS.githubRepoGrouping])
      ? settings[STORAGE_KEYS.githubRepoGrouping]
      : "service",
    urlComparison: URL_COMPARISON_MODES.includes(settings[STORAGE_KEYS.urlComparison])
      ? settings[STORAGE_KEYS.urlComparison]
      : "ignore-hash",
    rulePriorityMode: RULE_PRIORITY_MODES.includes(settings[STORAGE_KEYS.rulePriorityMode])
      ? settings[STORAGE_KEYS.rulePriorityMode]
      : "custom-first",
    enabledRuleNames: rawEnabledRules === undefined
      ? new Set(groupRules.map((rule) => rule.name))
      : enabledRuleNames,
    customRules: sanitizeCustomRules(settings[STORAGE_KEYS.customRules] ?? []),
  };
}

function buildEnabledRulesForSave(enabledRuleNames, groupRules) {
  return groupRules
    .map((rule) => rule.name)
    .filter((name) => enabledRuleNames.has(name));
}

/**
 * カスタムルールを並び替えた新しい配列を返す。範囲外は元の順序を返す。
 * @param {object[]} customRules
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {object[]}
 */
function reorderCustomRules(customRules, fromIndex, toIndex) {
  if (
    !Array.isArray(customRules)
    || fromIndex === toIndex
    || fromIndex < 0
    || fromIndex >= customRules.length
    || toIndex < 0
    || toIndex >= customRules.length
  ) {
    return customRules;
  }

  const next = [...customRules];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * カスタムルールを指定方向へ 1 つ動かす。
 * @param {object[]} customRules
 * @param {string} ruleId
 * @param {number} offset
 * @returns {object[]}
 */
function moveCustomRule(customRules, ruleId, offset) {
  const fromIndex = customRules.findIndex((rule) => rule.id === ruleId);
  if (fromIndex === -1) {
    return customRules;
  }
  return reorderCustomRules(customRules, fromIndex, fromIndex + offset);
}

function getActiveRules(
  groupRules,
  enabledRuleNames,
  customRules,
  rulePriorityMode = "custom-first",
  githubRepoGrouping = "service",
) {
  const customActiveRules = customRules.filter((rule) => rule.enabled).map(compileCustomRule);
  const standardActiveRules = groupRules.filter((rule) => enabledRuleNames.has(rule.name));

  const rules = rulePriorityMode === "standard-first"
    ? [...standardActiveRules, ...customActiveRules]
    : [...customActiveRules, ...standardActiveRules];

  if (githubRepoGrouping === "repository") {
    insertGitHubRepositoryRule(rules);
  }

  return rules;
}

function getManagedRules(groupRules, customRules, githubRepoGrouping = "service") {
  const rules = [
    ...customRules.map(compileCustomRule),
    ...groupRules,
  ];

  if (githubRepoGrouping === "repository") {
    insertGitHubRepositoryRule(rules);
  }

  return rules;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseListInput(value) {
  return value
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildJiraPattern(issueKey) {
  const escapedKey = escapeRegExp(issueKey.toUpperCase());
  return `(?:/browse/|[?&]selectedIssue=)${escapedKey}(?:[/?#&]|$)`;
}

function extractJiraIssueKeys(url) {
  if (!url) {
    return [];
  }

  const matches = new Set();

  for (const match of url.matchAll(/\/browse\/([A-Z][A-Z0-9_]*-\d+)/gi)) {
    matches.add(match[1].toUpperCase());
  }

  try {
    const parsedUrl = new URL(url);
    const selectedIssue = parsedUrl.searchParams.get("selectedIssue");
    if (selectedIssue && /^[A-Z][A-Z0-9_]*-\d+$/i.test(selectedIssue)) {
      matches.add(selectedIssue.toUpperCase());
    }
  } catch {
    // URLとして解釈できない場合は browse パスの抽出結果だけ使う
  }

  return [...matches];
}

function buildGoogleDocPattern(docId) {
  const escapedId = escapeRegExp(docId);
  return `docs\\.google\\.com/(?:document|spreadsheets|presentation|forms|drawings)/d/${escapedId}(?:[/?#]|$)`;
}

function extractGoogleDocIds(url) {
  if (!url) {
    return [];
  }

  const matches = new Set();
  for (const match of url.matchAll(/docs\.google\.com\/(?:document|spreadsheets|presentation|forms|drawings)\/d\/([-_a-zA-Z0-9]{25,})/g)) {
    matches.add(match[1]);
  }

  return [...matches];
}

function mergeDocIds(currentValue, docIds) {
  const merged = new Set([
    ...parseListInput(currentValue),
    ...docIds,
  ]);
  return [...merged].join(", ");
}

function normalizeIssueKeys(value) {
  return parseListInput((value ?? []).join(","))
    .map((key) => key.toUpperCase())
    .filter((key) => /^[A-Z][A-Z0-9_]*-\d+$/.test(key));
}

function normalizeDocIds(value) {
  return parseListInput((value ?? []).join(","))
    .filter((docId) => /^[-_a-zA-Z0-9]{25,}$/.test(docId));
}

function normalizePatterns(value) {
  const patterns = parseListInput((value ?? []).join("\n"));

  for (const pattern of patterns) {
    try {
      new RegExp(pattern, "i");
    } catch {
      return null;
    }
  }

  return patterns;
}

function sanitizeCustomRule(rule) {
  if (!rule || typeof rule !== "object") {
    return null;
  }

  const name = String(rule.name ?? "").trim();
  const id = String(rule.id ?? "").trim();
  const color = ALLOWED_COLORS.includes(rule.color) ? rule.color : "blue";
  const enabled = rule.enabled !== false;

  if (!id || !name) {
    return null;
  }

  let issueKeys = [];
  let docIds = [];
  let patterns = [];

  if (rule.type === "jira-keys") {
    issueKeys = normalizeIssueKeys(rule.issueKeys ?? []);
  } else if (rule.type === "google-doc-ids") {
    docIds = normalizeDocIds(rule.docIds ?? []);
  } else if (rule.type === "url-pattern") {
    patterns = normalizePatterns(rule.patterns ?? []);
  } else {
    issueKeys = normalizeIssueKeys(rule.issueKeys ?? []);
    docIds = normalizeDocIds(rule.docIds ?? []);
    patterns = normalizePatterns(rule.patterns ?? []);
  }

  if (!patterns) {
    return null;
  }

  if (issueKeys.length === 0 && docIds.length === 0 && patterns.length === 0) {
    return null;
  }

  return { id, name, color, enabled, issueKeys, docIds, patterns };
}

function sanitizeCustomRules(rules) {
  return rules
    .map(sanitizeCustomRule)
    .filter(Boolean);
}

function compileCustomRule(rule) {
  return {
    name: rule.name,
    color: rule.color,
    patterns: [
      ...(rule.issueKeys ?? []).map((issueKey) => new RegExp(buildJiraPattern(issueKey), "i")),
      ...(rule.docIds ?? []).map((docId) => new RegExp(buildGoogleDocPattern(docId), "i")),
      ...(rule.patterns ?? []).map((pattern) => new RegExp(pattern, "i")),
    ],
  };
}

function createPatternPreview(rule) {
  const parts = [];
  if ((rule.issueKeys ?? []).length > 0) parts.push(`Jira課題: ${rule.issueKeys.join(", ")}`);
  if ((rule.docIds ?? []).length > 0) parts.push(`Google Doc: ${rule.docIds.join(", ")}`);
  if ((rule.patterns ?? []).length > 0) parts.push(rule.patterns.join(", "));
  return parts.join(" / ");
}

function mergeIssueKeys(currentValue, issueKeys) {
  const merged = new Set([
    ...parseListInput(currentValue).map((key) => key.toUpperCase()),
    ...issueKeys.map((key) => key.toUpperCase()),
  ]);
  return [...merged].join(", ");
}

function serializeCustomRules(customRules) {
  return JSON.stringify({
    version: CUSTOM_RULES_EXPORT_VERSION,
    customRules,
  }, null, 2);
}

function parseImportedCustomRules(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("JSON形式が不正です");
  }

  const rawRules = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.customRules)
      ? parsed.customRules
      : null;

  if (!rawRules) {
    throw new Error("カスタムルールの形式ではありません");
  }

  const customRules = sanitizeCustomRules(rawRules);
  if (customRules.length === 0) {
    throw new Error("有効なカスタムルールが含まれていません");
  }

  return customRules;
}

function resolveCommandShortcuts(commands, fallbackShortcuts = DEFAULT_COMMAND_SHORTCUTS) {
  const shortcuts = {};

  for (const [commandName, fallbackShortcut] of Object.entries(fallbackShortcuts)) {
    const command = commands.find((item) => item.name === commandName);
    shortcuts[commandName] = command?.shortcut || fallbackShortcut || "未設定";
  }

  return shortcuts;
}

export {
  STORAGE_KEYS,
  ALLOWED_COLORS,
  CUSTOM_RULES_EXPORT_VERSION,
  DEFAULT_COMMAND_SHORTCUTS,
  getDefaultSettings,
  buildEnabledRuleNames,
  resolvePopupSettings,
  buildEnabledRulesForSave,
  getActiveRules,
  reorderCustomRules,
  moveCustomRule,
  getManagedRules,
  escapeRegExp,
  parseListInput,
  buildJiraPattern,
  extractJiraIssueKeys,
  mergeIssueKeys,
  buildGoogleDocPattern,
  extractGoogleDocIds,
  mergeDocIds,
  sanitizeCustomRule,
  sanitizeCustomRules,
  compileCustomRule,
  createPatternPreview,
  serializeCustomRules,
  parseImportedCustomRules,
  resolveCommandShortcuts,
};

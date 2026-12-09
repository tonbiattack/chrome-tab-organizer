import { ALLOWED_COLORS, STORAGE_KEYS, sanitizeCustomRule } from "./popup-logic.mjs";
import {
  DEFAULT_AUTO_UNGROUP_MINUTES,
  MAX_AUTO_UNGROUP_MINUTES,
  MIN_AUTO_UNGROUP_MINUTES,
  normalizeAutoUngroupMinutes,
  normalizeExcludedNames,
} from "./auto-ungroup.mjs";

/**
 * 外部設定ファイルのフォーマットバージョン。
 */
const SETTINGS_FILE_VERSION = 1;

const URL_COMPARISON_MODES = ["ignore-hash", "exact"];
const RULE_PRIORITY_MODES = ["custom-first", "standard-first"];
const GITHUB_REPO_GROUPING_MODES = ["service", "repository"];
const COLLAPSE_MODES = ["expanded", "collapsed", "preserve"];

const SETTINGS_FILE_KEYS = [
  "version",
  "allWindows",
  "mergeWindows",
  "autoGrouping",
  "autoUngroup",
  "autoUngroupMinutes",
  "ungroupExcludedNames",
  "collapseMode",
  "collapseGroups",
  "urlComparison",
  "githubRepoGrouping",
  "rulePriorityMode",
  "enabledRules",
  "customRules",
];

const CUSTOM_RULE_KEYS = ["id", "name", "color", "enabled", "issueKeys", "docIds", "patterns"];

const JIRA_ISSUE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;
const GOOGLE_DOC_ID_PATTERN = /^[-_a-zA-Z0-9]{25,}$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function pushTypeError(errors, path, expected) {
  errors.push(`${path}: ${expected}を指定してください`);
}

function validateStringArray(errors, path, value) {
  if (!Array.isArray(value)) {
    pushTypeError(errors, path, "配列");
    return null;
  }
  if (value.some((item) => typeof item !== "string")) {
    errors.push(`${path}: すべて文字列にしてください`);
    return null;
  }
  return value;
}

/**
 * 設定のスナップショットを外部設定ファイル形式に変換する。
 * @param {object} settings
 * @param {boolean} settings.allWindows
 * @param {boolean} [settings.mergeWindows]
 * @param {boolean} [settings.autoGrouping]
 * @param {boolean} [settings.autoUngroup]
 * @param {number} [settings.autoUngroupMinutes]
 * @param {string[]} [settings.ungroupExcludedNames]
 * @param {string} settings.collapseMode
 * @param {string} settings.urlComparison
 * @param {string} [settings.githubRepoGrouping]
 * @param {string} settings.rulePriorityMode
 * @param {Set<string>|string[]} settings.enabledRuleNames
 * @param {object[]} settings.customRules
 * @returns {object}
 */
function createSettingsSnapshot({
  allWindows,
  mergeWindows,
  autoGrouping,
  autoUngroup,
  autoUngroupMinutes,
  ungroupExcludedNames,
  collapseMode,
  urlComparison,
  githubRepoGrouping,
  rulePriorityMode,
  enabledRuleNames,
  customRules,
}) {
  const enabledRules = Array.from(enabledRuleNames ?? []).sort();

  return {
    version: SETTINGS_FILE_VERSION,
    allWindows: Boolean(allWindows),
    mergeWindows: Boolean(mergeWindows),
    autoGrouping: Boolean(autoGrouping),
    autoUngroup: Boolean(autoUngroup),
    autoUngroupMinutes: normalizeAutoUngroupMinutes(
      autoUngroupMinutes,
      DEFAULT_AUTO_UNGROUP_MINUTES,
    ),
    ungroupExcludedNames: normalizeExcludedNames(ungroupExcludedNames),
    collapseMode: COLLAPSE_MODES.includes(collapseMode) ? collapseMode : "expanded",
    urlComparison: URL_COMPARISON_MODES.includes(urlComparison) ? urlComparison : "ignore-hash",
    githubRepoGrouping: GITHUB_REPO_GROUPING_MODES.includes(githubRepoGrouping) ? githubRepoGrouping : "service",
    rulePriorityMode: RULE_PRIORITY_MODES.includes(rulePriorityMode) ? rulePriorityMode : "custom-first",
    enabledRules,
    customRules: (customRules ?? []).map((rule) => ({
      id: rule.id,
      name: rule.name,
      color: rule.color,
      enabled: rule.enabled !== false,
      issueKeys: [...(rule.issueKeys ?? [])],
      docIds: [...(rule.docIds ?? [])],
      patterns: [...(rule.patterns ?? [])],
    })),
  };
}

/**
 * 設定ファイルの内容を文字列にする。
 * @param {object} snapshot
 * @returns {string}
 */
function serializeSettingsFile(snapshot) {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

function validateCustomRules(errors, customRules) {
  if (!Array.isArray(customRules)) {
    pushTypeError(errors, "customRules", "配列");
    return null;
  }

  const seenIds = new Set();
  const normalized = [];

  customRules.forEach((rule, index) => {
    const path = `customRules[${index}]`;
    if (!isPlainObject(rule)) {
      errors.push(`${path}: オブジェクトにしてください`);
      return;
    }

    for (const key of Object.keys(rule)) {
      if (!CUSTOM_RULE_KEYS.includes(key)) {
        errors.push(`${path}: 未知のキーです: ${key}`);
      }
    }

    const id = typeof rule.id === "string" ? rule.id.trim() : "";
    if (!id) {
      errors.push(`${path}.id: 空でない文字列にしてください`);
    } else if (seenIds.has(id)) {
      errors.push(`${path}.id: 重複しています: ${id}`);
    }
    seenIds.add(id);

    if (typeof rule.name !== "string" || rule.name.trim() === "") {
      errors.push(`${path}.name: 空でない文字列にしてください`);
    }

    if (!ALLOWED_COLORS.includes(rule.color)) {
      errors.push(`${path}.color: ${ALLOWED_COLORS.join(" / ")} のいずれかにしてください`);
    }

    if (rule.enabled !== undefined && typeof rule.enabled !== "boolean") {
      pushTypeError(errors, `${path}.enabled`, "真偽値");
    }

    const issueKeys = rule.issueKeys === undefined ? [] : validateStringArray(errors, `${path}.issueKeys`, rule.issueKeys);
    for (const issueKey of issueKeys ?? []) {
      if (!JIRA_ISSUE_KEY_PATTERN.test(issueKey)) {
        errors.push(`${path}.issueKeys: Jira 課題キーの形式ではありません: ${issueKey}`);
      }
    }

    const docIds = rule.docIds === undefined ? [] : validateStringArray(errors, `${path}.docIds`, rule.docIds);
    for (const docId of docIds ?? []) {
      if (!GOOGLE_DOC_ID_PATTERN.test(docId)) {
        errors.push(`${path}.docIds: Google Doc ID の形式ではありません: ${docId}`);
      }
    }

    const patterns = rule.patterns === undefined ? [] : validateStringArray(errors, `${path}.patterns`, rule.patterns);
    for (const pattern of patterns ?? []) {
      try {
        new RegExp(pattern, "i");
      } catch {
        errors.push(`${path}.patterns: 正規表現として解釈できません: ${pattern}`);
      }
    }

    if ((issueKeys ?? []).length === 0 && (docIds ?? []).length === 0 && (patterns ?? []).length === 0) {
      errors.push(`${path}: Jira課題キー・Google Doc ID・URLパターンのいずれかを指定してください`);
    }

    const normalizedRule = sanitizeCustomRule({
      id,
      name: rule.name,
      color: rule.color,
      enabled: rule.enabled,
      issueKeys,
      docIds,
      patterns,
    });
    if (normalizedRule) {
      normalized.push(normalizedRule);
    }
  });

  return normalized;
}

/**
 * 外部設定ファイルの文字列を検証し、保存用の設定へ変換する。
 * 不正な場合は `{ ok: false, errors }` を返し、既存設定は変更しない。
 * @param {string} text
 * @param {{groupRules?: object[]}} [options]
 * @returns {{ok: true, settings: object} | {ok: false, errors: string[]}}
 */
function parseSettingsFile(text, { groupRules = [] } = {}) {
  if (typeof text !== "string") {
    return { ok: false, errors: ["設定ファイルを文字列として読み込めませんでした"] };
  }

  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`JSONとして解析できません: ${error.message}`] };
  }

  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["設定ファイルのルートはオブジェクトにしてください"] };
  }

  const errors = [];

  for (const key of Object.keys(raw)) {
    if (!SETTINGS_FILE_KEYS.includes(key)) {
      errors.push(`未知のキーです: ${key}`);
    }
  }

  if (raw.version !== undefined && raw.version !== SETTINGS_FILE_VERSION) {
    errors.push(`version: ${SETTINGS_FILE_VERSION} を指定してください: ${raw.version}`);
  }

  const settings = {};

  if (raw.allWindows !== undefined) {
    if (typeof raw.allWindows !== "boolean") {
      pushTypeError(errors, "allWindows", "真偽値");
    } else {
      settings[STORAGE_KEYS.allWindows] = raw.allWindows;
    }
  }

  if (raw.mergeWindows !== undefined) {
    if (typeof raw.mergeWindows !== "boolean") {
      pushTypeError(errors, "mergeWindows", "真偽値");
    } else {
      settings[STORAGE_KEYS.mergeWindows] = raw.mergeWindows;
    }
  }

  if (raw.autoGrouping !== undefined) {
    if (typeof raw.autoGrouping !== "boolean") {
      pushTypeError(errors, "autoGrouping", "真偽値");
    } else {
      settings[STORAGE_KEYS.autoGrouping] = raw.autoGrouping;
    }
  }

  if (raw.autoUngroup !== undefined) {
    if (typeof raw.autoUngroup !== "boolean") {
      pushTypeError(errors, "autoUngroup", "真偽値");
    } else {
      settings[STORAGE_KEYS.autoUngroup] = raw.autoUngroup;
    }
  }

  if (raw.autoUngroupMinutes !== undefined) {
    if (
      typeof raw.autoUngroupMinutes !== "number"
      || !Number.isInteger(raw.autoUngroupMinutes)
      || raw.autoUngroupMinutes < MIN_AUTO_UNGROUP_MINUTES
      || raw.autoUngroupMinutes > MAX_AUTO_UNGROUP_MINUTES
    ) {
      errors.push(
        `autoUngroupMinutes: ${MIN_AUTO_UNGROUP_MINUTES}〜${MAX_AUTO_UNGROUP_MINUTES} の整数にしてください`,
      );
    } else {
      settings[STORAGE_KEYS.autoUngroupMinutes] = raw.autoUngroupMinutes;
    }
  }

  if (raw.ungroupExcludedNames !== undefined) {
    const excludedNames = validateStringArray(errors, "ungroupExcludedNames", raw.ungroupExcludedNames);
    if (excludedNames) {
      settings[STORAGE_KEYS.ungroupExcludedNames] = normalizeExcludedNames(excludedNames);
    }
  }

  if (raw.collapseMode !== undefined) {
    if (!COLLAPSE_MODES.includes(raw.collapseMode)) {
      errors.push(`collapseMode: ${COLLAPSE_MODES.join(" / ")} のいずれかにしてください`);
    } else {
      settings[STORAGE_KEYS.collapseMode] = raw.collapseMode;
    }
  }

  // 旧フォーマットの collapseGroups も受け付け、collapseMode に読み替える。
  if (raw.collapseGroups !== undefined) {
    if (typeof raw.collapseGroups !== "boolean") {
      pushTypeError(errors, "collapseGroups", "真偽値");
    } else if (raw.collapseMode === undefined) {
      settings[STORAGE_KEYS.collapseMode] = raw.collapseGroups ? "collapsed" : "expanded";
    }
  }

  if (raw.urlComparison !== undefined) {
    if (!URL_COMPARISON_MODES.includes(raw.urlComparison)) {
      errors.push(`urlComparison: ${URL_COMPARISON_MODES.join(" / ")} のいずれかにしてください`);
    } else {
      settings[STORAGE_KEYS.urlComparison] = raw.urlComparison;
    }
  }

  if (raw.githubRepoGrouping !== undefined) {
    if (!GITHUB_REPO_GROUPING_MODES.includes(raw.githubRepoGrouping)) {
      errors.push(`githubRepoGrouping: ${GITHUB_REPO_GROUPING_MODES.join(" / ")} のいずれかにしてください`);
    } else {
      settings[STORAGE_KEYS.githubRepoGrouping] = raw.githubRepoGrouping;
    }
  }

  if (raw.rulePriorityMode !== undefined) {
    if (!RULE_PRIORITY_MODES.includes(raw.rulePriorityMode)) {
      errors.push(`rulePriorityMode: ${RULE_PRIORITY_MODES.join(" / ")} のいずれかにしてください`);
    } else {
      settings[STORAGE_KEYS.rulePriorityMode] = raw.rulePriorityMode;
    }
  }

  if (raw.enabledRules !== undefined) {
    const enabledRules = validateStringArray(errors, "enabledRules", raw.enabledRules);
    const knownNames = new Set(groupRules.map((rule) => rule.name));
    for (const name of enabledRules ?? []) {
      if (knownNames.size > 0 && !knownNames.has(name)) {
        errors.push(`enabledRules: 未知のルール名です: ${name}`);
      }
    }
    if (enabledRules) {
      settings[STORAGE_KEYS.enabledRules] = enabledRules;
    }
  }

  if (raw.customRules !== undefined) {
    const customRules = validateCustomRules(errors, raw.customRules);
    if (customRules) {
      settings[STORAGE_KEYS.customRules] = customRules;
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, settings };
}

export {
  SETTINGS_FILE_VERSION,
  SETTINGS_FILE_KEYS,
  createSettingsSnapshot,
  serializeSettingsFile,
  parseSettingsFile,
};

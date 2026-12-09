/**
 * 自動グループ解除の設定値・判定ロジック。Chrome API に依存しない純粋ロジック。
 */

const AUTO_UNGROUP_ALARM_NAME = "tab-organizer-auto-ungroup";
const DEFAULT_AUTO_UNGROUP_MINUTES = 30;
const MIN_AUTO_UNGROUP_MINUTES = 1;
const MAX_AUTO_UNGROUP_MINUTES = 1440;

/**
 * 自動解除までの分数を 1〜1440 の整数に丸める。
 * @param {unknown} value
 * @param {number} [fallback]
 * @returns {number}
 */
function normalizeAutoUngroupMinutes(value, fallback = DEFAULT_AUTO_UNGROUP_MINUTES) {
  if (value === "" || value === null || value === undefined || typeof value === "boolean") {
    return fallback;
  }

  const minutes = Number(value);
  if (!Number.isFinite(minutes)) {
    return fallback;
  }

  return Math.min(
    MAX_AUTO_UNGROUP_MINUTES,
    Math.max(MIN_AUTO_UNGROUP_MINUTES, Math.round(minutes)),
  );
}

/**
 * 除外するグループ名の配列を、空要素・重複（大文字小文字を無視）を除いて整える。
 * @param {unknown} value 配列またはカンマ・改行区切りの文字列
 * @returns {string[]}
 */
function normalizeExcludedNames(value) {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\n,]+/)
      : [];

  const names = [];
  const seen = new Set();

  for (const item of items) {
    const name = String(item ?? "").trim();
    if (!name) {
      continue;
    }

    const key = name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    names.push(name);
  }

  return names;
}

/**
 * グループ名が除外設定に一致するか。前後の空白と大文字小文字は無視する。
 * @param {string} title
 * @param {string[]} excludedNames
 * @returns {boolean}
 */
function isGroupNameExcluded(title, excludedNames) {
  const key = String(title ?? "").trim().toLowerCase();
  if (!key) {
    return false;
  }

  return normalizeExcludedNames(excludedNames).some((name) => name.toLowerCase() === key);
}

/**
 * 除外するグループ名を入力欄向けの文字列にする。
 * @param {string[]} names
 * @returns {string}
 */
function serializeExcludedNames(names) {
  return normalizeExcludedNames(names).join(", ");
}

export {
  AUTO_UNGROUP_ALARM_NAME,
  DEFAULT_AUTO_UNGROUP_MINUTES,
  MIN_AUTO_UNGROUP_MINUTES,
  MAX_AUTO_UNGROUP_MINUTES,
  normalizeAutoUngroupMinutes,
  normalizeExcludedNames,
  isGroupNameExcluded,
  serializeExcludedNames,
};

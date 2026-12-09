import {
  compileStandardRules,
  isManagedGroupTitle,
} from "./tab-organizer-core.mjs";
import {
  planDuplicateRemoval,
  planGrouping,
} from "./tab-organizer-planner.mjs";

const GROUP_RULES_PATH = "src/group-rules.json";

let cachedStandardRules = null;

/**
 * 標準グループルールを読み込む。読み込み結果はモジュール内でキャッシュする。
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<object[]>}
 */
async function loadStandardRules(fetchImpl = fetch) {
  if (cachedStandardRules) {
    return cachedStandardRules;
  }

  const response = await fetchImpl(chrome.runtime.getURL(GROUP_RULES_PATH));
  if (!response.ok) {
    throw new Error(`グループルールを読み込めませんでした: ${response.status}`);
  }

  cachedStandardRules = compileStandardRules(await response.json());
  return cachedStandardRules;
}

/**
 * テスト用にキャッシュを破棄する。
 */
function resetStandardRulesCache() {
  cachedStandardRules = null;
}

/**
 * 重複タブを削除する。
 * @param {Array<object>} tabs
 * @param {{protectPinned?: boolean, protectActive?: boolean}} [options]
 * @returns {Promise<{removed: number, kept: number}>}
 */
async function removeDuplicateTabs(tabs, options = {}) {
  const plan = planDuplicateRemoval(tabs, options);
  if (plan.closable.length > 0) {
    await chrome.tabs.remove(plan.closable.map((tab) => tab.id));
  }

  return {
    removed: plan.closable.length,
    kept: plan.totalTabs - plan.closable.length,
  };
}

/**
 * 1 ウィンドウ分の整理計画を作る。Chrome API は読み取りのみ。
 * @param {number} windowId
 * @param {object[]} rules
 * @param {object} [options]
 * @returns {Promise<{windowId: number, plan: object, tabs: object[], groups: object[]}>}
 */
async function buildGroupPlanForWindow(windowId, rules, options = {}) {
  const [tabs, groups] = await Promise.all([
    chrome.tabs.query({ windowId }),
    chrome.tabGroups.query({ windowId }),
  ]);

  return {
    windowId,
    plan: planGrouping(tabs, groups, rules, options),
    tabs,
    groups,
  };
}

/**
 * 整理計画を適用する。
 * @param {{windowId: number, plan: object}} windowPlan
 * @returns {Promise<{groupCount: number}>}
 */
async function applyGroupPlan(windowPlan) {
  const { windowId, plan } = windowPlan;

  let index = plan.startIndex;
  for (const tabId of plan.movableTabIds) {
    await chrome.tabs.move(tabId, { index });
    index += 1;
  }

  if (plan.ungroupTabIds.length > 0) {
    await chrome.tabs.ungroup(plan.ungroupTabIds);
  }

  const currentTabs = await chrome.tabs.query({ windowId });
  const currentTabIds = new Set(currentTabs.map((tab) => tab.id));

  let groupCount = 0;
  for (const group of plan.groups) {
    const tabIds = group.tabIds.filter((tabId) => currentTabIds.has(tabId));
    if (tabIds.length === 0) {
      continue;
    }

    const groupId = await chrome.tabs.group({
      tabIds,
      createProperties: { windowId },
    });
    await chrome.tabGroups.update(groupId, {
      title: group.name,
      color: group.color,
      collapsed: group.collapsed,
    });
    groupCount += 1;
  }

  return { groupCount };
}

/**
 * タブを整理してグループ化する。
 * @param {Array<object>} tabs 同一ウィンドウのタブ
 * @param {number} windowId
 * @param {object[]} rules
 * @param {object} [options]
 * @returns {Promise<{groupCount: number}>}
 */
async function sortAndGroupTabs(tabs, windowId, rules, options = {}) {
  const existingGroups = await chrome.tabGroups.query({ windowId });
  const plan = planGrouping(tabs, existingGroups, rules, options);
  return applyGroupPlan({ windowId, plan });
}

/**
 * 管理対象のタブグループをすべて解除する。
 * @param {boolean} allWindows すべてのウィンドウを対象にするか
 * @param {object[]} rules 管理対象判定に使うルール
 * @returns {Promise<{ungroupedCount: number}>}
 */
async function ungroupAllTabs(allWindows, rules) {
  const [tabs, groups] = await Promise.all([
    chrome.tabs.query(allWindows ? {} : { currentWindow: true }),
    chrome.tabGroups.query(allWindows ? {} : { windowId: chrome.windows.WINDOW_ID_CURRENT }),
  ]);

  const tabsByGroupId = new Map();
  for (const tab of tabs) {
    if (typeof tab.groupId !== "number" || tab.groupId < 0) {
      continue;
    }
    if (!tabsByGroupId.has(tab.groupId)) {
      tabsByGroupId.set(tab.groupId, []);
    }
    tabsByGroupId.get(tab.groupId).push(tab);
  }

  const managedGroupIds = groups
    .filter((group) => isManagedGroupTitle(group.title, tabsByGroupId.get(group.id) ?? [], rules))
    .map((group) => group.id);

  if (managedGroupIds.length === 0) {
    return { ungroupedCount: 0 };
  }

  await chrome.tabs.ungroup(managedGroupIds);
  return { ungroupedCount: managedGroupIds.length };
}

export {
  loadStandardRules,
  resetStandardRulesCache,
  removeDuplicateTabs,
  buildGroupPlanForWindow,
  applyGroupPlan,
  sortAndGroupTabs,
  ungroupAllTabs,
};

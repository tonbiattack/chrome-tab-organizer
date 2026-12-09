import {
  compileStandardRules,
  isManagedGroupTitle,
} from "./tab-organizer-core.mjs";
import {
  planDuplicateRemoval,
  planGrouping,
  summarizeGroupPlans,
} from "./tab-organizer-planner.mjs";
import {
  buildTabsSnapshot,
  isUndoRecordAvailable,
  planUndoRestore,
} from "./tab-organizer-undo.mjs";
import { isGroupNameExcluded } from "./auto-ungroup.mjs";

const GROUP_RULES_PATH = "src/group-rules.json";
const UNDO_STORAGE_KEY = "undo:last";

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

function getUndoStorage() {
  return chrome?.storage?.session ?? chrome?.storage?.local ?? null;
}

async function writeUndoRecord(record) {
  const storage = getUndoStorage();
  if (!storage) {
    return false;
  }

  await storage.set({ [UNDO_STORAGE_KEY]: record });
  return true;
}

/**
 * 直前の操作スナップショットを読み出す。期限切れ・保存なしは null。
 * @param {number} [now]
 * @returns {Promise<object|null>}
 */
async function readUndoRecord(now = Date.now()) {
  const storage = getUndoStorage();
  if (!storage) {
    return null;
  }

  const data = await storage.get(UNDO_STORAGE_KEY);
  const record = data?.[UNDO_STORAGE_KEY] ?? null;
  return isUndoRecordAvailable(record, now) ? record : null;
}

async function clearUndoRecord() {
  const storage = getUndoStorage();
  if (storage) {
    await storage.remove(UNDO_STORAGE_KEY);
  }
}

/**
 * 操作前のタブ状態を Undo 用に保存する。
 * @param {Array<object>} tabs
 * @param {"dedup"|"sort"|"ungroup"} operation
 * @param {number} [now]
 * @returns {Promise<object|null>}
 */
async function captureUndoSnapshot(tabs, operation, now = Date.now()) {
  if (!Array.isArray(tabs) || tabs.length === 0) {
    return null;
  }

  const windowIds = new Set(tabs.map((tab) => tab.windowId));
  const groups = await chrome.tabGroups.query({});
  const record = buildTabsSnapshot(
    tabs,
    groups.filter((group) => windowIds.has(group.windowId)),
    operation,
    now,
  );

  return (await writeUndoRecord(record)) ? record : null;
}

/**
 * 直前の整理・重複削除を元に戻す。
 * 残っているタブは並び順とグループを復元し、削除済みタブは URL から開き直す。
 * @param {{now?: number}} [options]
 * @returns {Promise<object>}
 */
async function undoLastOperation(options = {}) {
  const now = options.now ?? Date.now();
  const record = await readUndoRecord(now);
  if (!record) {
    return { ok: false, reason: "unavailable" };
  }

  const currentTabs = await chrome.tabs.query({});
  const restorePlan = planUndoRestore(record, currentTabs);
  const errors = [];
  let createdTabs = 0;

  if (restorePlan.skippedWindows.length > 0) {
    errors.push(
      `閉じられたウィンドウ ${restorePlan.skippedWindows.length} 件は復元できません`,
    );
  }

  for (const disposition of restorePlan.dispositions) {
    if (disposition.tabId !== null) {
      continue;
    }

    try {
      const created = await chrome.tabs.create({
        url: disposition.url,
        windowId: disposition.windowId,
        pinned: disposition.pinned,
        active: false,
      });
      disposition.tabId = created.id;
      createdTabs += 1;
    } catch (error) {
      errors.push(`タブを開けませんでした: ${disposition.url} (${error.message})`);
    }
  }

  const dispositionsByWindow = new Map();
  for (const disposition of restorePlan.dispositions) {
    if (disposition.tabId === null) {
      continue;
    }
    if (!dispositionsByWindow.has(disposition.windowId)) {
      dispositionsByWindow.set(disposition.windowId, []);
    }
    dispositionsByWindow.get(disposition.windowId).push(disposition);
  }

  for (const dispositions of dispositionsByWindow.values()) {
    dispositions.sort((a, b) => a.index - b.index);
    for (const disposition of dispositions) {
      try {
        await chrome.tabs.move(disposition.tabId, { index: disposition.index });
      } catch (error) {
        errors.push(`タブを移動できませんでした: ${error.message}`);
      }
    }
  }

  if (restorePlan.ungroupTabIds.length > 0) {
    try {
      await chrome.tabs.ungroup(restorePlan.ungroupTabIds);
    } catch (error) {
      errors.push(`グループを解除できませんでした: ${error.message}`);
    }
  }

  let restoredGroups = 0;
  for (const group of restorePlan.groups) {
    const tabIds = group.dispositionIndexes
      .map((index) => restorePlan.dispositions[index].tabId)
      .filter((tabId) => tabId !== null);

    if (tabIds.length === 0) {
      continue;
    }

    try {
      const groupId = await chrome.tabs.group({
        tabIds,
        createProperties: { windowId: group.windowId },
      });
      await chrome.tabGroups.update(groupId, {
        title: group.title,
        color: group.color,
        collapsed: group.collapsed,
      });
      restoredGroups += 1;
    } catch (error) {
      errors.push(`グループを復元できませんでした: ${group.title} (${error.message})`);
    }
  }

  await clearUndoRecord();

  return {
    ok: true,
    operation: record.operation,
    restoredTabs: restorePlan.dispositions.length,
    createdTabs,
    restoredGroups,
    errors,
    partialFailure: errors.length > 0,
  };
}

/**
 * 重複タブを削除する。
 * @param {Array<object>} tabs
 * @param {{protectPinned?: boolean, protectActive?: boolean, recordUndo?: boolean}} [options]
 * @returns {Promise<{removed: number, kept: number}>}
 */
async function removeDuplicateTabs(tabs, options = {}) {
  const plan = planDuplicateRemoval(tabs, options);
  if (plan.closable.length > 0 && options.recordUndo) {
    await captureUndoSnapshot(tabs, "dedup");
  }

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
 * 他のウィンドウのタブを指定ウィンドウへ移動し、空になったウィンドウを閉じる。
 * 通常ウィンドウ同士の移動だけを行い、シークレット状態が異なるウィンドウは対象外にする。
 * @param {number} windowId 移動先のウィンドウ ID
 * @returns {Promise<{movedTabCount: number, sourceWindowCount: number}>}
 */
async function mergeWindowsInto(windowId) {
  const target = await chrome.windows.get(windowId);
  const windows = await chrome.windows.getAll({ populate: false });
  const sources = windows.filter((window) => (
    window.id !== windowId
    && window.type === "normal"
    && Boolean(window.incognito) === Boolean(target.incognito)
  ));

  let movedTabCount = 0;
  for (const source of sources) {
    const tabs = (await chrome.tabs.query({ windowId: source.id }))
      .sort((left, right) => left.index - right.index);
    // ピン留めタブは「ピン留め領域の先頭」へ逆順に移す（末尾指定は Chrome に拒否されることがある）。
    const pinnedTabs = tabs.filter((tab) => tab.pinned);
    for (const tab of [...pinnedTabs].reverse()) {
      await chrome.tabs.move(tab.id, { windowId, index: 0 });
      movedTabCount += 1;
    }
    for (const tab of tabs.filter((item) => !item.pinned)) {
      await chrome.tabs.move(tab.id, { windowId, index: -1 });
      movedTabCount += 1;
    }

    try {
      await chrome.windows.remove(source.id);
    } catch {
      // 最後のタブを移動した時点で Chrome がウィンドウを閉じた場合は無視する。
    }
  }

  return { movedTabCount, sourceWindowCount: sources.length };
}

/**
 * 複数ウィンドウを 1 つに統合した場合の整理計画を、実際に移動せずに組み立てる。
 * 元ウィンドウのタブは移動後にグループから外れる想定で、groupId を -1 として扱う。
 * @param {number} windowId 統合先のウィンドウ ID
 * @param {object[]} rules
 * @param {object} [options]
 * @returns {Promise<{windowId: number, plan: object, tabs: object[], groups: object[], sourceWindowCount: number}>}
 */
async function buildMergedWindowPlan(windowId, rules, options = {}) {
  const target = await chrome.windows.get(windowId);
  const windows = await chrome.windows.getAll({ populate: false });
  const sourceWindows = windows.filter((window) => (
    window.id !== windowId
    && window.type === "normal"
    && Boolean(window.incognito) === Boolean(target.incognito)
  ));

  const [allTabs, targetGroups] = await Promise.all([
    chrome.tabs.query({}),
    chrome.tabGroups.query({ windowId }),
  ]);

  const targetTabs = allTabs
    .filter((tab) => tab.windowId === windowId)
    .sort((left, right) => left.index - right.index);
  const sourceTabs = [];
  for (const window of sourceWindows) {
    sourceTabs.push(
      ...allTabs
        .filter((tab) => tab.windowId === window.id)
        .sort((left, right) => left.index - right.index),
    );
  }

  const tabs = [...targetTabs, ...sourceTabs].map((tab, index) => ({
    ...tab,
    windowId,
    index,
    groupId: tab.windowId === windowId ? tab.groupId : -1,
  }));

  return {
    windowId,
    plan: planGrouping(tabs, targetGroups, rules, options),
    tabs,
    groups: targetGroups,
    sourceWindowCount: sourceWindows.length,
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
 * 対象タブをウィンドウごとに整理する。複数ウィンドウでも Undo 用スナップショットは 1 回だけ保存する。
 * @param {Array<object>} tabs
 * @param {object[]} rules
 * @param {object} [options]
 * @returns {Promise<{groupCount: number, windowCount: number}>}
 */
async function sortAllWindowsTabs(tabs, rules, options = {}) {
  const { recordUndo = false, snapshotTabs = tabs, ...sortOptions } = options;

  if (recordUndo) {
    await captureUndoSnapshot(snapshotTabs, "sort");
  }

  const tabsByWindow = new Map();
  for (const tab of tabs) {
    if (!tabsByWindow.has(tab.windowId)) {
      tabsByWindow.set(tab.windowId, []);
    }
    tabsByWindow.get(tab.windowId).push(tab);
  }

  let groupCount = 0;
  for (const [windowId, windowTabs] of tabsByWindow) {
    const result = await sortAndGroupTabs(windowTabs, windowId, rules, sortOptions);
    groupCount += result.groupCount;
  }

  return { groupCount, windowCount: tabsByWindow.size };
}

/**
 * タブグループを解除する（タブは閉じない）。
 * @param {boolean} allWindows すべてのウィンドウを対象にするか
 * @param {{excludeNames?: string[], managedRules?: object[]|null}} [options]
 *   excludeNames: 解除しないグループ名（大文字小文字と前後空白は無視）
 *   managedRules: 指定した場合、拡張が管理するグループだけを解除する
 * @returns {Promise<{ungroupedCount: number}>}
 */
async function ungroupAllGroups(allWindows, options = {}) {
  const { excludeNames = [], managedRules = null } = options;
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

  const targetGroupIds = new Set();
  for (const group of groups) {
    if (isGroupNameExcluded(group.title, excludeNames)) {
      continue;
    }
    if (
      managedRules
      && !isManagedGroupTitle(group.title, tabsByGroupId.get(group.id) ?? [], managedRules)
    ) {
      continue;
    }
    targetGroupIds.add(group.id);
  }

  if (targetGroupIds.size === 0) {
    return { ungroupedCount: 0 };
  }

  const tabIdsToUngroup = [...tabsByGroupId.entries()]
    .filter(([groupId]) => targetGroupIds.has(groupId))
    .flatMap(([, groupTabs]) => groupTabs.map((tab) => tab.id));

  if (tabIdsToUngroup.length > 0) {
    await chrome.tabs.ungroup(tabIdsToUngroup);
  }

  return { ungroupedCount: targetGroupIds.size };
}

export {
  loadStandardRules,
  resetStandardRulesCache,
  removeDuplicateTabs,
  buildGroupPlanForWindow,
  buildMergedWindowPlan,
  mergeWindowsInto,
  applyGroupPlan,
  summarizeGroupPlans,
  sortAndGroupTabs,
  sortAllWindowsTabs,
  ungroupAllGroups,
  captureUndoSnapshot,
  readUndoRecord,
  clearUndoRecord,
  undoLastOperation,
};

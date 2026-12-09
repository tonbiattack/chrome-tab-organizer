import {
  isManagedGroupTitle,
  isSupportedUrl,
  matchRule,
  normalizeUrl,
  ruleIndex,
} from "./tab-organizer-core.mjs";

/**
 * タブグループの折りたたみ方。
 * - expanded: 常に展開
 * - collapsed: アクティブタブを含まない限り折りたたむ
 * - preserve: 既存グループの状態を維持（新規は展開）
 */
const COLLAPSE_MODES = ["expanded", "collapsed", "preserve"];

/**
 * 重複削除の計画を立てる。Chrome API は呼ばない。
 * @param {Array<object>} tabs
 * @param {{protectPinned?: boolean, protectActive?: boolean, urlComparison?: "ignore-hash"|"exact"}} [options]
 * @returns {{closable: Array<object>, duplicateGroups: Array<object>, totalTabs: number}}
 */
function planDuplicateRemoval(tabs, options = {}) {
  const protectPinned = options.protectPinned !== false;
  const protectActive = options.protectActive !== false;
  const urlComparison = options.urlComparison === "exact" ? "exact" : "ignore-hash";
  const comparisonKey = urlComparison === "exact"
    ? (tab) => tab.url ?? ""
    : (tab) => normalizeUrl(tab.url);

  const buckets = new Map();
  for (const tab of tabs) {
    if (!isSupportedUrl(tab.url)) {
      continue;
    }

    const key = comparisonKey(tab);
    if (!buckets.has(key)) {
      buckets.set(key, []);
    }
    buckets.get(key).push(tab);
  }

  const closable = [];
  const duplicateGroups = [];

  for (const bucket of buckets.values()) {
    if (bucket.length < 2) {
      continue;
    }

    const activeTab = protectActive ? bucket.find((tab) => tab.active) : undefined;
    const pinnedTab = protectPinned ? bucket.find((tab) => tab.pinned) : undefined;
    const keeper = activeTab ?? pinnedTab ?? bucket[0];

    const closedTabs = bucket.filter((tab) => {
      if (tab === keeper) {
        return false;
      }
      if (protectPinned && tab.pinned) {
        return false;
      }
      if (protectActive && tab.active) {
        return false;
      }
      return true;
    });

    if (closedTabs.length === 0) {
      continue;
    }

    duplicateGroups.push({
      url: keeper.url,
      keeperId: keeper.id,
      closedTabIds: closedTabs.map((tab) => tab.id),
    });
    closable.push(...closedTabs.map((tab) => ({
      id: tab.id,
      url: tab.url,
      index: tab.index,
      windowId: tab.windowId,
      pinned: Boolean(tab.pinned),
    })));
  }

  return {
    closable,
    duplicateGroups,
    totalTabs: tabs.filter((tab) => isSupportedUrl(tab.url)).length,
  };
}

/**
 * グループ内のタブを元の並び順で返す。
 * @param {object[]} tabs
 * @returns {object[]}
 */
function sortByIndex(tabs) {
  return [...tabs].sort((left, right) => (left.index ?? 0) - (right.index ?? 0));
}

/**
 * グループの折りたたみ状態を決める。
 * @param {string} mode
 * @param {object[]} groupTabs
 * @param {object|undefined} existingGroup
 * @returns {boolean}
 */
function resolveCollapsed(mode, groupTabs, existingGroup) {
  if (groupTabs.some((tab) => tab.active)) {
    return false;
  }

  if (mode === "collapsed") {
    return true;
  }

  if (mode === "preserve" && existingGroup) {
    return Boolean(existingGroup.collapsed);
  }

  return false;
}

/**
 * タブ整理の計画を立てる。Chrome API は呼ばない。
 * @param {Array<object>} tabs 同一ウィンドウのタブ（index 順）
 * @param {Array<object>} existingGroups 同一ウィンドウのタブグループ
 * @param {object[]} rules 有効なグループ化ルール（優先順）
 * @param {object} [options]
 * @param {"expanded"|"collapsed"|"preserve"} [options.collapseMode]
 * @param {object[]} [options.managedRules] 管理対象判定に使うルール（無効化されたルールも含む）
 * @returns {object}
 */
function planGrouping(tabs, existingGroups, rules, options = {}) {
  const collapseMode = COLLAPSE_MODES.includes(options.collapseMode) ? options.collapseMode : "expanded";
  const managedRules = options.managedRules ?? rules;

  const groupById = new Map((existingGroups ?? []).map((group) => [group.id, group]));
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

  const managedGroupIds = new Set();
  const manualGroupIds = new Set();
  for (const [groupId, groupTabs] of tabsByGroupId) {
    const existingGroup = groupById.get(groupId);
    const title = existingGroup?.title ?? "";
    if (isManagedGroupTitle(title, groupTabs, managedRules)) {
      managedGroupIds.add(groupId);
    } else {
      manualGroupIds.add(groupId);
    }
  }

  const pinnedTabIds = new Set(tabs.filter((tab) => tab.pinned).map((tab) => tab.id));
  const preservedTabIds = new Set(pinnedTabIds);
  for (const tab of tabs) {
    if (typeof tab.groupId === "number" && tab.groupId >= 0 && manualGroupIds.has(tab.groupId)) {
      preservedTabIds.add(tab.id);
    }
  }

  const groupedTabs = new Map();
  const otherTabs = [];

  for (const tab of tabs) {
    if (!isSupportedUrl(tab.url) || preservedTabIds.has(tab.id)) {
      continue;
    }

    const match = matchRule(tab.url, rules);
    if (!match) {
      otherTabs.push(tab);
      continue;
    }

    if (!groupedTabs.has(match.name)) {
      groupedTabs.set(match.name, {
        name: match.name,
        color: match.color,
        rule: match.rule ?? match,
        tabs: [],
      });
    }
    groupedTabs.get(match.name).tabs.push(tab);
  }

  const orderedGroups = [...groupedTabs.values()]
    .sort((left, right) => {
      const leftIndex = ruleIndex(rules, left.rule);
      const rightIndex = ruleIndex(rules, right.rule);
      if (leftIndex !== rightIndex) {
        return leftIndex - rightIndex;
      }
      return (sortByIndex(left.tabs)[0]?.index ?? 0) - (sortByIndex(right.tabs)[0]?.index ?? 0);
    })
    .map((group) => {
      const groupTabs = sortByIndex(group.tabs);
      const existingGroup = findExistingGroupByTitle(existingGroups, group.name);
      return {
        name: group.name,
        color: group.color,
        tabIds: groupTabs.map((tab) => tab.id),
        collapsed: resolveCollapsed(collapseMode, groupTabs, existingGroup),
        ruleId: group.rule?.id ?? null,
      };
    });

  const movableTabs = [
    ...orderedGroups.flatMap((group) => group.tabIds.map((tabId) => tabs.find((tab) => tab.id === tabId))),
    ...sortByIndex(otherTabs),
  ].filter(Boolean);

  const ungroupTabIds = [];
  for (const groupId of managedGroupIds) {
    for (const tab of tabsByGroupId.get(groupId) ?? []) {
      ungroupTabIds.push(tab.id);
    }
  }

  return {
    groups: orderedGroups.filter((group) => group.tabIds.length > 0),
    groupCount: orderedGroups.filter((group) => group.tabIds.length > 0).length,
    movableTabIds: movableTabs.map((tab) => tab.id),
    startIndex: pinnedTabIds.size,
    preservedTabIds: [...preservedTabIds],
    managedGroupIds: [...managedGroupIds],
    manualGroupIds: [...manualGroupIds],
    ungroupTabIds,
    collapseMode,
  };
}

/**
 * 既存グループから同じタイトルのものを探す。
 * @param {Array<object>|undefined} existingGroups
 * @param {string} title
 * @returns {object|undefined}
 */
function findExistingGroupByTitle(existingGroups, title) {
  return (existingGroups ?? []).find((group) => group.title === title);
}

/**
 * 整理計画を UI 表示用に集計する。Chrome API は呼ばない。
 * @param {Array<{plan: object}>} windowPlans
 * @returns {{groups: Array<{name: string, color: string, tabCount: number}>, groupCount: number, movedTabCount: number, windowCount: number}}
 */
function summarizeGroupPlans(windowPlans) {
  const groups = [];
  let movedTabCount = 0;

  for (const windowPlan of windowPlans) {
    const plan = windowPlan?.plan;
    if (!plan) {
      continue;
    }

    for (const group of plan.groups ?? []) {
      groups.push({
        name: group.name,
        color: group.color,
        tabCount: group.tabIds.length,
      });
    }
    movedTabCount += plan.movableTabIds.length;
  }

  return {
    groups,
    groupCount: groups.length,
    movedTabCount,
    windowCount: windowPlans.length,
  };
}

/**
 * 同じ名前のグループを 1 ウィンドウへ集約する場合の移動量を集計する。Chrome API は呼ばない。
 * 実際に移動するウィンドウは、そのグループのタブが最も多いウィンドウ（同数なら ID の小さい方）。
 * @param {Array<{windowId: number, plan: object}>} windowPlans
 * @returns {{titles: Array<{name: string, color: string, tabCount: number, destinationWindowId: number, movingTabCount: number}>, movingTabCount: number, sourceWindowCount: number}}
 */
function planGroupConsolidation(windowPlans) {
  const byTitle = new Map();

  for (const windowPlan of windowPlans) {
    const plan = windowPlan?.plan;
    if (!plan) {
      continue;
    }
    const windowId = windowPlan.windowId ?? plan.windowId;
    for (const group of plan.groups ?? []) {
      const title = String(group.name ?? "").trim();
      if (!title) {
        continue;
      }
      const key = title.toLowerCase();
      if (!byTitle.has(key)) {
        byTitle.set(key, { name: title, color: group.color, windows: new Map() });
      }
      const entry = byTitle.get(key);
      entry.windows.set(windowId, (entry.windows.get(windowId) ?? 0) + group.tabIds.length);
    }
  }

  const titles = [];
  const sourceWindows = new Set();
  let movingTabCount = 0;

  for (const entry of byTitle.values()) {
    if (entry.windows.size < 2) {
      continue;
    }

    let destinationWindowId = null;
    let destinationCount = -1;
    for (const [windowId, count] of entry.windows) {
      if (
        count > destinationCount
        || (count === destinationCount && (destinationWindowId === null || windowId < destinationWindowId))
      ) {
        destinationWindowId = windowId;
        destinationCount = count;
      }
    }

    const tabCount = [...entry.windows.values()].reduce((sum, count) => sum + count, 0);
    const moving = tabCount - destinationCount;
    titles.push({
      name: entry.name,
      color: entry.color,
      tabCount,
      destinationWindowId,
      movingTabCount: moving,
    });
    movingTabCount += moving;

    for (const [windowId, count] of entry.windows) {
      if (windowId !== destinationWindowId && count > 0) {
        sourceWindows.add(windowId);
      }
    }
  }

  return { titles, movingTabCount, sourceWindowCount: sourceWindows.size };
}

export {
  COLLAPSE_MODES,
  planDuplicateRemoval,
  planGroupConsolidation,
  planGrouping,
  summarizeGroupPlans,
};

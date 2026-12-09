export const UNDO_TTL_MS = 5 * 60 * 1000;

const OPERATION_LABELS = {
  dedup: "重複タブの削除",
  sort: "タブの整理",
  ungroup: "グループの解除",
};

function normalizeGroupId(groupId) {
  return typeof groupId === "number" && groupId >= 0 ? groupId : -1;
}

/**
 * 操作前のタブ・グループ状態を復元用スナップショットに変換する。
 * @param {Array<object>} tabs
 * @param {Array<object>} groups
 * @param {"dedup"|"sort"|"ungroup"} operation
 * @param {number} [createdAt]
 * @returns {object}
 */
function buildTabsSnapshot(tabs, groups, operation, createdAt = Date.now()) {
  const sortedTabs = [...tabs].sort(
    (a, b) => a.windowId - b.windowId || a.index - b.index,
  );

  const snapshotTabs = sortedTabs.map((tab) => ({
    url: tab.url,
    pinned: Boolean(tab.pinned),
    index: tab.index,
    windowId: tab.windowId,
    groupId: normalizeGroupId(tab.groupId),
  }));

  const windowIds = [...new Set(snapshotTabs.map((tab) => tab.windowId))].sort(
    (a, b) => a - b,
  );
  const groupIds = new Set(snapshotTabs.map((tab) => tab.groupId));

  const snapshotGroups = groups
    .filter((group) => groupIds.has(group.id))
    .map((group) => ({
      id: group.id,
      windowId: group.windowId,
      title: group.title ?? "",
      color: group.color ?? "grey",
      collapsed: Boolean(group.collapsed),
    }));

  return {
    version: 1,
    operation,
    createdAt,
    windows: windowIds,
    tabs: snapshotTabs,
    groups: snapshotGroups,
  };
}

/**
 * スナップショットが期限内で復元可能かどうか。
 * @param {object|null|undefined} record
 * @param {number} [now]
 * @returns {boolean}
 */
function isUndoRecordAvailable(record, now = Date.now()) {
  if (!record || record.version !== 1 || !Array.isArray(record.tabs)) {
    return false;
  }
  if (record.tabs.length === 0 || !Number.isFinite(record.createdAt)) {
    return false;
  }

  const elapsed = now - record.createdAt;
  return elapsed >= 0 && elapsed <= UNDO_TTL_MS;
}

/**
 * Undo ボタンに表示するラベルを返す。復元できない場合は null。
 * @param {object|null|undefined} record
 * @param {number} [now]
 * @returns {string|null}
 */
function describeUndoRecord(record, now = Date.now()) {
  if (!isUndoRecordAvailable(record, now)) {
    return null;
  }

  const label = OPERATION_LABELS[record.operation] ?? "操作";
  return `「${label}」を元に戻す`;
}

/**
 * スナップショットと現在のタブから復元手順を組み立てる。Chrome API は呼ばない。
 * 現在も残っているタブは URL とピン留め状態の一致で対応付け、見つからないタブは
 * URL から開き直す対象として返す。
 * @param {object} snapshot
 * @param {Array<object>} currentTabs
 * @returns {object}
 */
function planUndoRestore(snapshot, currentTabs) {
  const windows = snapshot.windows ?? [];
  const currentByWindow = new Map();
  for (const tab of currentTabs) {
    if (!currentByWindow.has(tab.windowId)) {
      currentByWindow.set(tab.windowId, []);
    }
    currentByWindow.get(tab.windowId).push(tab);
  }
  for (const list of currentByWindow.values()) {
    list.sort((a, b) => a.index - b.index);
  }

  const usedTabIds = new Set();
  const dispositions = [];
  const existingWindows = new Set(currentTabs.map((tab) => tab.windowId));
  const targetWindows = windows.filter((windowId) => existingWindows.has(windowId));
  const skippedWindows = windows.filter((windowId) => !existingWindows.has(windowId));

  for (const tab of snapshot.tabs) {
    if (!targetWindows.includes(tab.windowId)) {
      continue;
    }

    const candidates = currentByWindow.get(tab.windowId) ?? [];
    const match = candidates.find(
      (candidate) =>
        !usedTabIds.has(candidate.id) &&
        candidate.url === tab.url &&
        Boolean(candidate.pinned) === Boolean(tab.pinned),
    );

    if (match) {
      usedTabIds.add(match.id);
    }

    dispositions.push({
      tabId: match?.id ?? null,
      url: tab.url,
      pinned: Boolean(tab.pinned),
      index: tab.index,
      windowId: tab.windowId,
      groupKey: tab.groupId >= 0 ? tab.groupId : null,
    });
  }

  const snapshotGroupIds = new Set(snapshot.groups.map((group) => group.id));
  const groupById = new Map(snapshot.groups.map((group) => [group.id, group]));
  const groups = [];

  dispositions.forEach((disposition, dispositionIndex) => {
    if (disposition.groupKey === null || !groupById.has(disposition.groupKey)) {
      return;
    }

    let group = groups.find((entry) => entry.key === disposition.groupKey);
    if (!group) {
      const definition = groupById.get(disposition.groupKey);
      group = {
        key: disposition.groupKey,
        windowId: disposition.windowId,
        title: definition.title,
        color: definition.color,
        collapsed: definition.collapsed,
        dispositionIndexes: [],
      };
      groups.push(group);
    }
    group.dispositionIndexes.push(dispositionIndex);
  });

  const ungroupTabIds = currentTabs
    .filter(
      (tab) =>
        targetWindows.includes(tab.windowId) &&
        typeof tab.groupId === "number" &&
        tab.groupId >= 0 &&
        !snapshotGroupIds.has(tab.groupId),
    )
    .map((tab) => tab.id);

  const createdCount = dispositions.filter(
    (disposition) => disposition.tabId === null,
  ).length;

  return {
    dispositions,
    groups,
    ungroupTabIds,
    skippedWindows,
    createdCount,
    matchedCount: dispositions.length - createdCount,
  };
}

export {
  buildTabsSnapshot,
  isUndoRecordAvailable,
  describeUndoRecord,
  planUndoRestore,
};

import {
  UNDO_TTL_MS,
  buildTabsSnapshot,
  describeUndoRecord,
  isUndoRecordAvailable,
  planUndoRestore,
} from "../src/tab-organizer-undo.mjs";

function makeGroups() {
  return [
    { id: 5, windowId: 1, title: "GitHub", color: "purple", collapsed: true },
    { id: 7, windowId: 1, title: "未使用", color: "grey", collapsed: false },
  ];
}

describe("buildTabsSnapshot", () => {
  test("ウィンドウ・index 順に並べ、必要なタブとグループだけを保存する", () => {
    const tabs = [
      { id: 9, windowId: 2, index: 1, url: "https://b.example/", pinned: false, groupId: -1 },
      { id: 1, windowId: 1, index: 0, url: "https://a.example/", pinned: true, groupId: 5 },
      { id: 2, windowId: 1, index: 1, url: "https://c.example/", pinned: false, groupId: 5 },
    ];

    const snapshot = buildTabsSnapshot(tabs, makeGroups(), "dedup", 1000);

    expect(snapshot).toEqual({
      version: 1,
      operation: "dedup",
      createdAt: 1000,
      windows: [1, 2],
      tabs: [
        { url: "https://a.example/", pinned: true, index: 0, windowId: 1, groupId: 5 },
        { url: "https://c.example/", pinned: false, index: 1, windowId: 1, groupId: 5 },
        { url: "https://b.example/", pinned: false, index: 1, windowId: 2, groupId: -1 },
      ],
      groups: [
        { id: 5, windowId: 1, title: "GitHub", color: "purple", collapsed: true },
      ],
    });
  });

  test("groupId が無いタブは -1 として扱う", () => {
    const snapshot = buildTabsSnapshot(
      [{ id: 1, windowId: 1, index: 0, url: "https://a/", pinned: false, groupId: undefined }],
      [],
      "sort",
      0,
    );

    expect(snapshot.tabs[0].groupId).toBe(-1);
  });
});

describe("isUndoRecordAvailable", () => {
  const record = { version: 1, operation: "sort", createdAt: 1000, tabs: [{ url: "https://a/" }] };

  test("期限内なら true", () => {
    expect(isUndoRecordAvailable(record, 1000 + UNDO_TTL_MS)).toBe(true);
  });

  test("期限を過ぎたら false", () => {
    expect(isUndoRecordAvailable(record, 1000 + UNDO_TTL_MS + 1)).toBe(false);
  });

  test("未来の記録・タブなし・不正な形式は false", () => {
    expect(isUndoRecordAvailable(record, 999)).toBe(false);
    expect(isUndoRecordAvailable({ ...record, tabs: [] }, 1000)).toBe(false);
    expect(isUndoRecordAvailable({ ...record, createdAt: "x" }, 1000)).toBe(false);
    expect(isUndoRecordAvailable(null, 1000)).toBe(false);
  });
});

describe("describeUndoRecord", () => {
  test("操作名つきのラベルを返す", () => {
    expect(describeUndoRecord({ version: 1, operation: "dedup", createdAt: 0, tabs: [{ url: "a" }] }, 0)).toBe(
      "「重複タブの削除」を元に戻す",
    );
  });

  test("期限切れは null", () => {
    expect(
      describeUndoRecord(
        { version: 1, operation: "sort", createdAt: 0, tabs: [{ url: "a" }] },
        UNDO_TTL_MS + 1,
      ),
    ).toBeNull();
  });
});

describe("planUndoRestore", () => {
  function createSnapshot() {
    return buildTabsSnapshot(
      [
        { id: 1, windowId: 1, index: 0, url: "https://a.example/", pinned: false, groupId: 5 },
        { id: 2, windowId: 1, index: 1, url: "https://b.example/", pinned: false, groupId: -1 },
        { id: 3, windowId: 1, index: 2, url: "https://a.example/", pinned: false, groupId: 5 },
        { id: 4, windowId: 2, index: 0, url: "https://d.example/", pinned: true, groupId: -1 },
      ],
      makeGroups(),
      "dedup",
      0,
    );
  }

  test("残っているタブは URL とピン留めで対応付け、削除済みは開き直し対象にする", () => {
    const currentTabs = [
      { id: 10, windowId: 1, index: 0, url: "https://a.example/", pinned: false, groupId: -1 },
      { id: 11, windowId: 1, index: 1, url: "https://x.example/", pinned: false, groupId: 99 },
      { id: 12, windowId: 2, index: 0, url: "https://d.example/", pinned: true, groupId: -1 },
    ];

    const plan = planUndoRestore(createSnapshot(), currentTabs);

    expect(plan.dispositions.map((entry) => entry.tabId)).toEqual([10, null, null, 12]);
    expect(plan.createdCount).toBe(2);
    expect(plan.matchedCount).toBe(2);
    expect(plan.dispositions[1]).toMatchObject({
      url: "https://b.example/",
      windowId: 1,
      index: 1,
      groupKey: null,
    });
    expect(plan.groups).toEqual([
      {
        key: 5,
        windowId: 1,
        title: "GitHub",
        color: "purple",
        collapsed: true,
        dispositionIndexes: [0, 2],
      },
    ]);
    expect(plan.ungroupTabIds).toEqual([11]);
    expect(plan.skippedWindows).toEqual([]);
  });

  test("hash 違いの URL は同一タブとして扱わない", () => {
    const currentTabs = [
      { id: 10, windowId: 1, index: 0, url: "https://a.example/#section", pinned: false, groupId: -1 },
    ];

    const plan = planUndoRestore(createSnapshot(), currentTabs);

    expect(plan.dispositions[0].tabId).toBeNull();
  });

  test("ピン留め状態が違うタブは対応付けない", () => {
    const currentTabs = [
      { id: 10, windowId: 1, index: 0, url: "https://a.example/", pinned: true, groupId: -1 },
    ];

    const plan = planUndoRestore(createSnapshot(), currentTabs);

    expect(plan.dispositions[0].tabId).toBeNull();
  });

  test("閉じられたウィンドウは復元対象から外す", () => {
    const currentTabs = [
      { id: 10, windowId: 1, index: 0, url: "https://a.example/", pinned: false, groupId: -1 },
    ];

    const plan = planUndoRestore(createSnapshot(), currentTabs);

    expect(plan.dispositions).toHaveLength(3);
    expect(plan.skippedWindows).toEqual([2]);
  });
});

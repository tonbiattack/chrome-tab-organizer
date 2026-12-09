import { jest } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { compileStandardRules } from "../src/tab-organizer-core.mjs";
import { buildTabsSnapshot, UNDO_TTL_MS } from "../src/tab-organizer-undo.mjs";
import {
  loadStandardRules,
  readUndoRecord,
  mergeWindowsInto,
  buildMergedWindowPlan,
  removeDuplicateTabs,
  resetStandardRulesCache,
  sortAllWindowsTabs,
  sortAndGroupTabs,
  undoLastOperation,
  ungroupAllGroups,
} from "../src/tab-organizer.mjs";

const rawRules = JSON.parse(readFileSync(resolve(process.cwd(), "src/group-rules.json"), "utf8"));
const STANDARD_RULES = compileStandardRules(rawRules);

function createTabsApi(tabs) {
  return {
    move: jest.fn(async () => {}),
    remove: jest.fn(async () => {}),
    ungroup: jest.fn(async () => {}),
    group: jest.fn(async () => 100),
    query: jest.fn(async () => tabs),
  };
}

describe("loadStandardRules", () => {
  beforeEach(() => {
    resetStandardRulesCache();
  });

  test("拡張内の JSON を読み込んで RegExp 付きルールにする", async () => {
    global.chrome = { runtime: { getURL: (path) => `chrome-extension://test/${path}` } };
    const fetchImpl = jest.fn(async () => ({
      ok: true,
      json: async () => rawRules,
    }));

    const rules = await loadStandardRules(fetchImpl);

    expect(fetchImpl).toHaveBeenCalledWith("chrome-extension://test/src/group-rules.json");
    expect(rules[0].patterns[0]).toBeInstanceOf(RegExp);
    expect(rules.map((rule) => rule.name)).toEqual(rawRules.map((rule) => rule.name));
  });

  test("2回目はキャッシュを返す", async () => {
    global.chrome = { runtime: { getURL: (path) => path } };
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => rawRules }));

    await loadStandardRules(fetchImpl);
    await loadStandardRules(fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test("読み込みに失敗したらエラーにする", async () => {
    global.chrome = { runtime: { getURL: (path) => path } };
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 404 }));

    await expect(loadStandardRules(fetchImpl)).rejects.toThrow("404");
  });
});

describe("removeDuplicateTabs", () => {
  test("削除対象をまとめて1回で閉じる", async () => {
    global.chrome = { tabs: createTabsApi([]) };
    const tabs = [
      { id: 1, url: "https://example.com/", index: 0 },
      { id: 2, url: "https://example.com/", index: 1 },
      { id: 3, url: "https://other.com/", index: 2 },
    ];

    const result = await removeDuplicateTabs(tabs, { protectPinned: false, protectActive: false });

    expect(result).toEqual({ removed: 1, kept: 2 });
    expect(chrome.tabs.remove).toHaveBeenCalledWith([2]);
  });

  test("重複がなければ閉じない", async () => {
    global.chrome = { tabs: createTabsApi([]) };
    const result = await removeDuplicateTabs([
      { id: 1, url: "https://example.com/" },
      { id: 2, url: "https://other.com/" },
    ]);

    expect(result.removed).toBe(0);
    expect(chrome.tabs.remove).not.toHaveBeenCalled();
  });
});

describe("sortAndGroupTabs", () => {
  let tabs;

  beforeEach(() => {
    tabs = [
      { id: 1, url: "https://github.com/repo", groupId: -1, index: 0 },
      { id: 2, url: "https://company.atlassian.net/browse/X", groupId: -1, index: 1 },
      { id: 3, url: "https://example.com/", groupId: -1, index: 2 },
    ];
    global.chrome = {
      tabs: createTabsApi(tabs),
      tabGroups: {
        query: jest.fn(async () => []),
        update: jest.fn(async () => {}),
      },
    };
  });

  test("計画どおりに移動・グループ化する", async () => {
    const result = await sortAndGroupTabs(tabs, 1, STANDARD_RULES);

    expect(result.groupCount).toBe(2);
    expect(chrome.tabs.move.mock.calls).toEqual([
      [2, { index: 0 }],
      [1, { index: 1 }],
      [3, { index: 2 }],
    ]);
    expect(chrome.tabs.group).toHaveBeenCalledWith({ tabIds: [2], createProperties: { windowId: 1 } });
    expect(chrome.tabs.group).toHaveBeenCalledWith({ tabIds: [1], createProperties: { windowId: 1 } });
    expect(chrome.tabGroups.update).toHaveBeenCalledWith(100, expect.objectContaining({ title: "Jira", color: "blue" }));
    expect(chrome.tabGroups.update).toHaveBeenCalledWith(100, expect.objectContaining({ title: "GitHub", color: "purple" }));
  });

  test("管理対象グループのタブを ungroup してから作り直す", async () => {
    tabs[0].groupId = 10;
    global.chrome.tabGroups.query = jest.fn(async () => [{ id: 10, title: "GitHub", windowId: 1 }]);

    await sortAndGroupTabs(tabs, 1, STANDARD_RULES);

    expect(chrome.tabs.ungroup).toHaveBeenCalledWith([1]);
  });

  test("手動グループは ungroup しない", async () => {
    tabs[0].groupId = 20;
    global.chrome.tabGroups.query = jest.fn(async () => [{ id: 20, title: "作業中", windowId: 1 }]);

    await sortAndGroupTabs(tabs, 1, STANDARD_RULES);

    expect(chrome.tabs.ungroup).not.toHaveBeenCalled();
  });

  test("折りたたみ設定をグループへ反映する", async () => {
    await sortAndGroupTabs(tabs, 1, STANDARD_RULES, { collapseMode: "collapsed" });

    expect(chrome.tabGroups.update).toHaveBeenCalledWith(100, expect.objectContaining({ collapsed: true }));
  });
});

describe("ungroupAllGroups", () => {
  beforeEach(() => {
    global.chrome = {
      windows: { WINDOW_ID_CURRENT: -2 },
      tabs: {
        query: jest.fn(async () => [
          { id: 1, groupId: 10 },
          { id: 2, groupId: 10 },
          { id: 3, groupId: 20 },
          { id: 4, groupId: -1 },
        ]),
        ungroup: jest.fn(async () => {}),
      },
      tabGroups: {
        query: jest.fn(async () => [
          { id: 10, title: "GitHub", windowId: 1 },
          { id: 20, title: "作業中", windowId: 1 },
        ]),
      },
    };
  });

  test("既定ではすべてのグループを解除する", async () => {
    const { ungroupedCount } = await ungroupAllGroups(false);
    expect(ungroupedCount).toBe(2);
    expect(chrome.tabs.ungroup).toHaveBeenCalledWith([1, 2, 3]);
  });

  test("除外名に一致するグループは残す", async () => {
    const { ungroupedCount } = await ungroupAllGroups(false, {
      excludeNames: ["作業中"],
    });
    expect(ungroupedCount).toBe(1);
    expect(chrome.tabs.ungroup).toHaveBeenCalledWith([1, 2]);
  });

  test("managedRules 指定時は拡張管理のグループだけ解除する", async () => {
    const { ungroupedCount } = await ungroupAllGroups(false, {
      managedRules: STANDARD_RULES,
    });
    expect(ungroupedCount).toBe(1);
    expect(chrome.tabs.ungroup).toHaveBeenCalledWith([1, 2]);
  });

  test("管理対象グループがなければ解除しない", async () => {
    global.chrome.tabGroups.query = jest.fn(async () => [
      { id: 20, title: "作業中", windowId: 1 },
    ]);
    const { ungroupedCount } = await ungroupAllGroups(false, {
      managedRules: STANDARD_RULES,
    });
    expect(ungroupedCount).toBe(0);
    expect(chrome.tabs.ungroup).not.toHaveBeenCalled();
  });

  test("allWindows=true のとき全ウィンドウを対象にクエリする", async () => {
    await ungroupAllGroups(true);
    expect(chrome.tabs.query).toHaveBeenCalledWith({});
    expect(chrome.tabGroups.query).toHaveBeenCalledWith({});
  });

  test("allWindows=false のとき現在のウィンドウのみクエリする", async () => {
    await ungroupAllGroups(false);
    expect(chrome.tabs.query).toHaveBeenCalledWith({ currentWindow: true });
    expect(chrome.tabGroups.query).toHaveBeenCalledWith({ windowId: -2 });
  });
});

function createStorageMock() {
  const data = {};
  return {
    data,
    get: jest.fn(async (key) => ({ [key]: data[key] })),
    set: jest.fn(async (values) => {
      Object.assign(data, values);
    }),
    remove: jest.fn(async (key) => {
      delete data[key];
    }),
  };
}

describe("sortAllWindowsTabs", () => {
  test("複数ウィンドウを整理し、Undo スナップショットは1回だけ保存する", async () => {
    const allTabs = [
      { id: 1, windowId: 1, url: "https://github.com/a/b", groupId: -1, index: 0 },
      { id: 2, windowId: 1, url: "https://example.com/", groupId: -1, index: 1 },
      { id: 3, windowId: 2, url: "https://company.atlassian.net/browse/X", groupId: -1, index: 0 },
    ];
    const storage = createStorageMock();
    global.chrome = {
      tabs: {
        query: jest.fn(async (query) =>
          query.windowId === undefined
            ? allTabs
            : allTabs.filter((tab) => tab.windowId === query.windowId),
        ),
        move: jest.fn(async () => {}),
        group: jest.fn(async () => 100),
        ungroup: jest.fn(async () => {}),
      },
      tabGroups: {
        query: jest.fn(async () => []),
        update: jest.fn(async () => {}),
      },
      storage: { session: storage },
    };

    const result = await sortAllWindowsTabs(allTabs, STANDARD_RULES, { recordUndo: true });

    expect(result.windowCount).toBe(2);
    expect(result.groupCount).toBe(2);
    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(storage.data["undo:last"]).toMatchObject({ operation: "sort", windows: [1, 2] });
    expect(storage.data["undo:last"].tabs).toHaveLength(3);
  });
});

describe("mergeWindowsInto", () => {
  function setupChrome({ windows, tabsByWindow }) {
    global.chrome = {
      windows: {
        get: jest.fn(async (windowId) => windows.find((window) => window.id === windowId)),
        getAll: jest.fn(async () => windows),
        remove: jest.fn(async () => {}),
      },
      tabs: {
        query: jest.fn(async ({ windowId }) => tabsByWindow[windowId] ?? []),
        move: jest.fn(async () => {}),
      },
    };
  }

  test("通常ウィンドウのタブを統合先へ移動し、元ウィンドウを閉じる", async () => {
    setupChrome({
      windows: [
        { id: 1, type: "normal", incognito: false },
        { id: 2, type: "normal", incognito: false },
        { id: 3, type: "normal", incognito: true },
      ],
      tabsByWindow: {
        2: [
          { id: 20, index: 1 },
          { id: 21, index: 0 },
        ],
        3: [{ id: 30, index: 0 }],
      },
    });

    const result = await mergeWindowsInto(1);

    expect(result).toEqual({ movedTabCount: 2, sourceWindowCount: 1 });
    expect(chrome.tabs.move.mock.calls).toEqual([
      [21, { windowId: 1, index: -1 }],
      [20, { windowId: 1, index: -1 }],
    ]);
    expect(chrome.windows.remove).toHaveBeenCalledWith(2);
    expect(chrome.windows.remove).not.toHaveBeenCalledWith(3);
  });

  test("ピン留めタブはピン留め領域の先頭へ逆順に移す", async () => {
    setupChrome({
      windows: [
        { id: 1, type: "normal", incognito: false },
        { id: 2, type: "normal", incognito: false },
      ],
      tabsByWindow: {
        2: [
          { id: 20, index: 0, pinned: true },
          { id: 21, index: 1, pinned: false },
          { id: 22, index: 2, pinned: true },
        ],
      },
    });

    await mergeWindowsInto(1);

    expect(chrome.tabs.move.mock.calls).toEqual([
      [22, { windowId: 1, index: 0 }],
      [20, { windowId: 1, index: 0 }],
      [21, { windowId: 1, index: -1 }],
    ]);
  });

  test("統合先のウィンドウが無ければ何もしない", async () => {
    setupChrome({
      windows: [{ id: 1, type: "normal", incognito: false }],
      tabsByWindow: {},
    });

    const result = await mergeWindowsInto(1);

    expect(result).toEqual({ movedTabCount: 0, sourceWindowCount: 0 });
    expect(chrome.tabs.move).not.toHaveBeenCalled();
  });
});

describe("buildMergedWindowPlan", () => {
  test("全ウィンドウのタブを統合先ウィンドウの計画としてまとめる", async () => {
    const allTabs = [
      { id: 1, windowId: 1, index: 0, url: "https://github.com/repo", groupId: -1 },
      { id: 2, windowId: 2, index: 0, url: "https://company.atlassian.net/browse/X", groupId: 10 },
      { id: 3, windowId: 3, index: 0, url: "https://example.com/", groupId: -1 },
    ];
    global.chrome = {
      windows: {
        get: jest.fn(async () => ({ id: 1, type: "normal", incognito: false })),
        getAll: jest.fn(async () => [
          { id: 1, type: "normal", incognito: false },
          { id: 2, type: "normal", incognito: false },
          { id: 3, type: "normal", incognito: true },
        ]),
      },
      tabs: { query: jest.fn(async () => allTabs) },
      tabGroups: { query: jest.fn(async () => []) },
    };

    const result = await buildMergedWindowPlan(1, STANDARD_RULES);

    expect(result.sourceWindowCount).toBe(1);
    expect(result.tabs.map((tab) => tab.id)).toEqual([1, 2]);
    expect(result.tabs.every((tab) => tab.windowId === 1)).toBe(true);
    expect(result.plan.groupCount).toBe(2);
  });
});

describe("undo", () => {
  function createUndoRecord() {
    return buildTabsSnapshot(
      [
        { id: 1, windowId: 1, index: 0, url: "https://a.example/", pinned: false, groupId: 5 },
        { id: 2, windowId: 1, index: 1, url: "https://b.example/", pinned: false, groupId: -1 },
        { id: 3, windowId: 1, index: 2, url: "https://a.example/", pinned: false, groupId: 5 },
      ],
      [{ id: 5, windowId: 1, title: "GitHub", color: "purple", collapsed: true }],
      "dedup",
      1000,
    );
  }

  function setupUndoChrome({ record, currentTabs, createImpl } = {}) {
    const storage = createStorageMock();
    if (record) {
      storage.data["undo:last"] = record;
    }

    global.chrome = {
      tabs: {
        query: jest.fn(async () => currentTabs),
        create: jest.fn(
          createImpl ??
            (async ({ url }) => ({ id: 20, url, windowId: 1, index: 2, pinned: false, groupId: -1 })),
        ),
        move: jest.fn(async () => {}),
        ungroup: jest.fn(async () => {}),
        group: jest.fn(async () => 500),
      },
      tabGroups: {
        query: jest.fn(async () => []),
        update: jest.fn(async () => {}),
      },
      storage: { session: storage },
    };

    return storage;
  }

  test("削除済みタブを開き直し、順序とグループを復元する", async () => {
    const currentTabs = [
      { id: 10, windowId: 1, index: 0, url: "https://a.example/", pinned: false, groupId: -1 },
      { id: 11, windowId: 1, index: 1, url: "https://b.example/", pinned: false, groupId: -1 },
      { id: 12, windowId: 1, index: 2, url: "https://x.example/", pinned: false, groupId: 99 },
    ];
    const storage = setupUndoChrome({ record: createUndoRecord(), currentTabs });

    const result = await undoLastOperation({ now: 1000 });

    expect(result).toMatchObject({
      ok: true,
      restoredTabs: 3,
      createdTabs: 1,
      restoredGroups: 1,
      partialFailure: false,
    });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: "https://a.example/",
      windowId: 1,
      pinned: false,
      active: false,
    });
    expect(chrome.tabs.move.mock.calls).toEqual([
      [10, { index: 0 }],
      [11, { index: 1 }],
      [20, { index: 2 }],
    ]);
    expect(chrome.tabs.ungroup).toHaveBeenCalledWith([12]);
    expect(chrome.tabs.group).toHaveBeenCalledWith({
      tabIds: [10, 20],
      createProperties: { windowId: 1 },
    });
    expect(chrome.tabGroups.update).toHaveBeenCalledWith(500, {
      title: "GitHub",
      color: "purple",
      collapsed: true,
    });
    expect(storage.remove).toHaveBeenCalledWith("undo:last");
  });

  test("タブを開き直せない場合は記録して残りを続行する", async () => {
    const record = buildTabsSnapshot(
      [
        { id: 1, windowId: 1, index: 0, url: "chrome://settings/", pinned: false, groupId: -1 },
        { id: 2, windowId: 1, index: 1, url: "https://ok.example/", pinned: false, groupId: -1 },
      ],
      [],
      "dedup",
      1000,
    );
    setupUndoChrome({
      record,
      currentTabs: [
        { id: 99, windowId: 1, index: 0, url: "https://keep.example/", pinned: false, groupId: -1 },
      ],
      createImpl: async ({ url }) => {
        if (url.startsWith("chrome://")) {
          throw new Error("Cannot open chrome:// URL");
        }
        return { id: 30, url, windowId: 1, index: 1, pinned: false, groupId: -1 };
      },
    });

    const result = await undoLastOperation({ now: 1000 });

    expect(result.ok).toBe(true);
    expect(result.partialFailure).toBe(true);
    expect(result.createdTabs).toBe(1);
    expect(result.errors[0]).toContain("chrome://settings/");
  });

  test("期限切れの記録は元に戻せない", async () => {
    const record = createUndoRecord();
    const storage = setupUndoChrome({ record, currentTabs: [] });
    const now = 1000 + UNDO_TTL_MS + 1;

    expect(await readUndoRecord(now)).toBeNull();
    const result = await undoLastOperation({ now });

    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  test("重複削除時に Undo 用スナップショットを保存する", async () => {
    const tabs = [
      { id: 1, windowId: 1, index: 0, url: "https://a.example/", pinned: false, groupId: -1 },
      { id: 2, windowId: 1, index: 1, url: "https://a.example/", pinned: false, groupId: -1 },
    ];
    const storage = createStorageMock();
    global.chrome = {
      tabs: { remove: jest.fn(async () => {}) },
      tabGroups: { query: jest.fn(async () => []) },
      storage: { session: storage },
    };

    await removeDuplicateTabs(tabs, {
      protectPinned: false,
      protectActive: false,
      recordUndo: true,
    });

    expect(storage.data["undo:last"]).toMatchObject({ operation: "dedup" });
    expect(storage.data["undo:last"].tabs).toHaveLength(2);
  });
});

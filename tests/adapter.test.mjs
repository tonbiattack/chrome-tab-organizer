import { jest } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { compileStandardRules } from "../src/tab-organizer-core.mjs";
import {
  loadStandardRules,
  removeDuplicateTabs,
  resetStandardRulesCache,
  sortAndGroupTabs,
  ungroupAllTabs,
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

describe("ungroupAllTabs", () => {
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

  test("拡張が管理するグループだけを解除する", async () => {
    const { ungroupedCount } = await ungroupAllTabs(false, STANDARD_RULES);
    expect(ungroupedCount).toBe(1);
    expect(chrome.tabs.ungroup).toHaveBeenCalledWith([10]);
  });

  test("管理対象グループがなければ解除しない", async () => {
    global.chrome.tabGroups.query = jest.fn(async () => [
      { id: 20, title: "作業中", windowId: 1 },
    ]);
    const { ungroupedCount } = await ungroupAllTabs(false, STANDARD_RULES);
    expect(ungroupedCount).toBe(0);
    expect(chrome.tabs.ungroup).not.toHaveBeenCalled();
  });

  test("allWindows=true のとき全ウィンドウを対象にクエリする", async () => {
    await ungroupAllTabs(true, STANDARD_RULES);
    expect(chrome.tabs.query).toHaveBeenCalledWith({});
    expect(chrome.tabGroups.query).toHaveBeenCalledWith({});
  });

  test("allWindows=false のとき現在のウィンドウのみクエリする", async () => {
    await ungroupAllTabs(false, STANDARD_RULES);
    expect(chrome.tabs.query).toHaveBeenCalledWith({ currentWindow: true });
    expect(chrome.tabGroups.query).toHaveBeenCalledWith({ windowId: -2 });
  });
});

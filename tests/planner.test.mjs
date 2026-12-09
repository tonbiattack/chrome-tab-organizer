import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { compileStandardRules } from "../src/tab-organizer-core.mjs";
import {
  planDuplicateRemoval,
  planGroupConsolidation,
  planGrouping,
  summarizeGroupPlans,
} from "../src/tab-organizer-planner.mjs";

const rawRules = JSON.parse(readFileSync(resolve(process.cwd(), "src/group-rules.json"), "utf8"));
const STANDARD_RULES = compileStandardRules(rawRules);

describe("planDuplicateRemoval", () => {
  test("重複URLのタブを削除対象にし、最初のタブだけ残す", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/", index: 0 },
      { id: 2, url: "https://example.com/", index: 1 },
      { id: 3, url: "https://other.com/", index: 2 },
    ]);

    expect(plan.closable.map((tab) => tab.id)).toEqual([2]);
    expect(plan.totalTabs).toBe(3);
    expect(plan.duplicateGroups).toEqual([
      { url: "https://example.com/", keeperId: 1, closedTabIds: [2] },
    ]);
  });

  test("重複がなければ削除対象は空", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/", index: 0 },
      { id: 2, url: "https://other.com/", index: 1 },
    ]);
    expect(plan.closable).toEqual([]);
  });

  test("ハッシュ違いは同一URLとして扱う", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/page#section1", index: 0 },
      { id: 2, url: "https://example.com/page#section2", index: 1 },
    ]);
    expect(plan.closable.map((tab) => tab.id)).toEqual([2]);
  });

  test("chrome:// URLは対象外", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "chrome://newtab/", index: 0 },
      { id: 2, url: "chrome://newtab/", index: 1 },
      { id: 3, url: "https://example.com/", index: 2 },
    ]);
    expect(plan.closable).toEqual([]);
    expect(plan.totalTabs).toBe(1);
  });

  test("3つ重複があれば2つを削除対象にする", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/", index: 0 },
      { id: 2, url: "https://example.com/", index: 1 },
      { id: 3, url: "https://example.com/", index: 2 },
    ]);
    expect(plan.closable.map((tab) => tab.id)).toEqual([2, 3]);
  });

  test("ピン留めタブは残し、アクティブタブも削除しない", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/", index: 0, pinned: false },
      { id: 2, url: "https://example.com/", index: 1, pinned: true },
      { id: 3, url: "https://example.com/", index: 2, active: true },
    ]);

    expect(plan.closable.map((tab) => tab.id)).toEqual([1]);
    expect(plan.duplicateGroups[0].keeperId).toBe(3);
  });

  test("アクティブタブはピン留めタブより優先して残す", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/", index: 0, pinned: true },
      { id: 2, url: "https://example.com/", index: 1, active: true },
      { id: 3, url: "https://example.com/", index: 2 },
    ]);

    expect(plan.closable.map((tab) => tab.id)).toEqual([3]);
    expect(plan.duplicateGroups[0].keeperId).toBe(2);
  });

  test("urlComparison が exact の場合はハッシュ違いを別URLとして扱う", () => {
    const tabs = [
      { id: 1, url: "https://example.com/page#section1", index: 0 },
      { id: 2, url: "https://example.com/page#section2", index: 1 },
    ];

    expect(planDuplicateRemoval(tabs).closable.map((tab) => tab.id)).toEqual([2]);
    expect(planDuplicateRemoval(tabs, { urlComparison: "exact" }).closable).toEqual([]);
  });

  test("urlComparison の不明な値は ignore-hash として扱う", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/page#section1", index: 0 },
      { id: 2, url: "https://example.com/page#section2", index: 1 },
    ], { urlComparison: "unknown" });

    expect(plan.closable.map((tab) => tab.id)).toEqual([2]);
  });

  test("protectPinned/protectActive を無効にすると従来どおり削除する", () => {
    const plan = planDuplicateRemoval([
      { id: 1, url: "https://example.com/", index: 0 },
      { id: 2, url: "https://example.com/", index: 1, pinned: true },
    ], { protectPinned: false, protectActive: false });

    expect(plan.closable.map((tab) => tab.id)).toEqual([2]);
  });
});

describe("planGrouping", () => {
  test("ルールに一致するタブをグループ化し、他のタブを後ろに置く", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: -1, index: 0 },
      { id: 2, url: "https://company.atlassian.net/browse/X", groupId: -1, index: 1 },
      { id: 3, url: "https://example.com/", groupId: -1, index: 2 },
    ];

    const plan = planGrouping(tabs, [], STANDARD_RULES);

    expect(plan.groupCount).toBe(2);
    expect(plan.groups.map((group) => group.name)).toEqual(["Jira", "GitHub"]);
    expect(plan.groups[0].tabIds).toEqual([2]);
    expect(plan.groups[1].tabIds).toEqual([1]);
    expect(plan.movableTabIds).toEqual([2, 1, 3]);
    expect(plan.startIndex).toBe(0);
  });

  test("ルール名と一致する既存グループは作り直すため ungroup 対象にする", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: 10, index: 0 },
      { id: 2, url: "https://example.com/", groupId: -1, index: 1 },
    ];
    const plan = planGrouping(tabs, [{ id: 10, title: "GitHub", windowId: 1 }], STANDARD_RULES);

    expect(plan.managedGroupIds).toEqual([10]);
    expect(plan.ungroupTabIds).toEqual([1]);
  });

  test("手動グループのタブは移動・解除しない", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: 20, index: 0 },
      { id: 2, url: "https://example.com/", groupId: -1, index: 1 },
    ];
    const plan = planGrouping(tabs, [{ id: 20, title: "作業中", windowId: 1 }], STANDARD_RULES);

    expect(plan.manualGroupIds).toEqual([20]);
    expect(plan.preservedTabIds).toContain(1);
    expect(plan.movableTabIds).toEqual([2]);
    expect(plan.ungroupTabIds).toEqual([]);
  });

  test("chrome:// URL は移動対象にしない", () => {
    const tabs = [
      { id: 1, url: "chrome://newtab/", groupId: -1, index: 0 },
      { id: 2, url: "https://github.com/repo", groupId: -1, index: 1 },
    ];
    const plan = planGrouping(tabs, [], STANDARD_RULES);
    expect(plan.movableTabIds).toEqual([2]);
  });

  test("ピン留めタブを保護し、その次の位置から移動する", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: -1, index: 0, pinned: true },
      { id: 2, url: "https://github.com/other", groupId: -1, index: 1 },
      { id: 3, url: "https://example.com/", groupId: -1, index: 2 },
    ];
    const plan = planGrouping(tabs, [], STANDARD_RULES);

    expect(plan.preservedTabIds).toContain(1);
    expect(plan.movableTabIds).toEqual([2, 3]);
    expect(plan.startIndex).toBe(1);
  });

  test("collapsed モードではアクティブタブを含まないグループを折りたたむ", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: -1, index: 0 },
      { id: 2, url: "https://company.atlassian.net/browse/X", groupId: -1, index: 1 },
      { id: 3, url: "https://example.com/", groupId: -1, index: 2 },
      { id: 4, url: "https://github.com/other", groupId: -1, index: 3 },
    ];
    const plan = planGrouping(tabs, [], STANDARD_RULES, { collapseMode: "collapsed" });

    const github = plan.groups.find((group) => group.name === "GitHub");
    expect(github.collapsed).toBe(true);
  });

  test("アクティブタブを含むグループは折りたたまない", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: -1, index: 0, active: true },
    ];
    const plan = planGrouping(tabs, [], STANDARD_RULES, { collapseMode: "collapsed" });
    expect(plan.groups[0].collapsed).toBe(false);
  });

  test("preserve モードでは既存グループの折りたたみ状態を維持する", () => {
    const tabs = [
      { id: 1, url: "https://github.com/repo", groupId: 10, index: 0 },
    ];
    const groups = [{ id: 10, title: "GitHub", windowId: 1, collapsed: true }];
    const plan = planGrouping(tabs, groups, STANDARD_RULES, { collapseMode: "preserve" });
    expect(plan.groups[0].collapsed).toBe(true);
  });

  test("グループ内のタブは元の index 順を保つ", () => {
    const tabs = [
      { id: 5, url: "https://github.com/b", groupId: -1, index: 0 },
      { id: 4, url: "https://github.com/a", groupId: -1, index: 1 },
    ];
    const plan = planGrouping(tabs, [], STANDARD_RULES);
    expect(plan.groups[0].tabIds).toEqual([5, 4]);
  });
});

describe("summarizeGroupPlans", () => {
  test("ウィンドウ計画をグループ名・色・タブ数・移動件数に集計する", () => {
    const summary = summarizeGroupPlans([
      {
        plan: {
          movableTabIds: [1, 2, 3],
          groups: [
            { name: "GitHub", color: "blue", tabIds: [1, 2] },
            { name: "Jira", color: "purple", tabIds: [3] },
          ],
        },
      },
      {
        plan: {
          movableTabIds: [4],
          groups: [
            { name: "Slack", color: "green", tabIds: [4] },
          ],
        },
      },
    ]);

    expect(summary.groups).toEqual([
      { name: "GitHub", color: "blue", tabCount: 2 },
      { name: "Jira", color: "purple", tabCount: 1 },
      { name: "Slack", color: "green", tabCount: 1 },
    ]);
    expect(summary.groupCount).toBe(3);
    expect(summary.movedTabCount).toBe(4);
    expect(summary.windowCount).toBe(2);
  });

  test("グループが無い計画でも移動件数を返す", () => {
    const summary = summarizeGroupPlans([
      { plan: { movableTabIds: [1, 2], groups: [] } },
    ]);

    expect(summary.groups).toEqual([]);
    expect(summary.groupCount).toBe(0);
    expect(summary.movedTabCount).toBe(2);
  });
});

describe("planGroupConsolidation", () => {
  function windowPlan(windowId, groups) {
    return {
      windowId,
      plan: {
        groups: groups.map(([name, tabCount, color = "blue"]) => ({
          name,
          color,
          tabIds: Array.from({ length: tabCount }, (_, index) => index + 1),
        })),
      },
    };
  }

  test("同名グループをタブ数が多いウィンドウへ集約する計画を返す", () => {
    const result = planGroupConsolidation([
      windowPlan(1, [["ChatGPT", 1], ["GitHub", 2]]),
      windowPlan(2, [["chatgpt", 3], ["GitHub", 1]]),
    ]);

    expect(result).toEqual({
      sourceWindowCount: 2,
      movingTabCount: 2,
      titles: [
        { name: "ChatGPT", color: "blue", tabCount: 4, destinationWindowId: 2, movingTabCount: 1 },
        { name: "GitHub", color: "blue", tabCount: 3, destinationWindowId: 1, movingTabCount: 1 },
      ],
    });
  });

  test("同じタブ数のときはウィンドウ ID が小さい方を集約先にする", () => {
    const result = planGroupConsolidation([
      windowPlan(2, [["Jira", 2]]),
      windowPlan(1, [["Jira", 2]]),
    ]);

    expect(result.titles).toEqual([
      { name: "Jira", color: "blue", tabCount: 4, destinationWindowId: 1, movingTabCount: 2 },
    ]);
    expect(result.movingTabCount).toBe(2);
  });

  test("1つのウィンドウにしか無いグループは集約しない", () => {
    const result = planGroupConsolidation([
      windowPlan(1, [["GitHub", 2]]),
      windowPlan(2, [["ChatGPT", 3]]),
    ]);

    expect(result.titles).toEqual([]);
    expect(result.movingTabCount).toBe(0);
  });
});

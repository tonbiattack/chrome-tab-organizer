import {
  createSettingsSnapshot,
  parseSettingsFile,
  serializeSettingsFile,
} from "../src/settings-file.mjs";
import { STORAGE_KEYS } from "../src/popup-logic.mjs";

const GROUP_RULES = [{ name: "GitHub" }, { name: "Jira" }];

const CUSTOM_RULES = [
  {
    id: "rule-a",
    name: "Sprint 42",
    color: "red",
    enabled: true,
    issueKeys: ["ABC-12"],
    docIds: [],
    patterns: ["example\\.com/42"],
  },
  {
    id: "rule-b",
    name: "設計資料",
    color: "blue",
    enabled: false,
    issueKeys: [],
    docIds: [],
    patterns: ["docs\\.example\\.com/design"],
  },
];

describe("createSettingsSnapshot / serializeSettingsFile", () => {
  test("設定をバージョン付きのスナップショットにする", () => {
    const snapshot = createSettingsSnapshot({
      allWindows: true,
      mergeWindows: true,
      collapseMode: "expanded",
      urlComparison: "exact",
      rulePriorityMode: "standard-first",
      enabledRuleNames: new Set(["Jira", "GitHub"]),
      customRules: CUSTOM_RULES,
    });

    expect(snapshot).toEqual({
      version: 1,
      allWindows: true,
      mergeWindows: true,
      autoGrouping: false,
      autoUngroup: false,
      autoUngroupMinutes: 30,
      ungroupExcludedNames: [],
      collapseMode: "expanded",
      urlComparison: "exact",
      githubRepoGrouping: "service",
      rulePriorityMode: "standard-first",
      enabledRules: ["GitHub", "Jira"],
      customRules: CUSTOM_RULES,
    });
  });

  test("GitHub のグループ化モードをスナップショットに含める", () => {
    const snapshot = createSettingsSnapshot({
      allWindows: false,
      collapseMode: "collapsed",
      urlComparison: "ignore-hash",
      githubRepoGrouping: "repository",
      rulePriorityMode: "custom-first",
      enabledRuleNames: [],
      customRules: [],
    });

    expect(snapshot.githubRepoGrouping).toBe("repository");

    const result = parseSettingsFile(serializeSettingsFile(snapshot), { groupRules: GROUP_RULES });
    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.githubRepoGrouping]).toBe("repository");
  });

  test("不正な GitHub のグループ化モードは service に丸める", () => {
    const snapshot = createSettingsSnapshot({
      allWindows: false,
      collapseMode: "expanded",
      urlComparison: "ignore-hash",
      githubRepoGrouping: "unknown",
      rulePriorityMode: "custom-first",
      enabledRuleNames: [],
      customRules: [],
    });

    expect(snapshot.githubRepoGrouping).toBe("service");
  });

  test("不正な設定値は既定値に丸める", () => {
    const snapshot = createSettingsSnapshot({
      allWindows: false,
      collapseMode: "expanded",
      urlComparison: "unknown",
      rulePriorityMode: "unknown",
      enabledRuleNames: [],
      customRules: [],
    });

    expect(snapshot.urlComparison).toBe("ignore-hash");
    expect(snapshot.rulePriorityMode).toBe("custom-first");
  });

  test("シリアライズした JSON を再解析すると内容が一致する", () => {
    const snapshot = createSettingsSnapshot({
      allWindows: false,
      collapseMode: "collapsed",
      urlComparison: "ignore-hash",
      rulePriorityMode: "custom-first",
      enabledRuleNames: new Set(["GitHub"]),
      customRules: CUSTOM_RULES,
    });

    const result = parseSettingsFile(serializeSettingsFile(snapshot), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.customRules]).toEqual(CUSTOM_RULES);
    expect(result.settings[STORAGE_KEYS.enabledRules]).toEqual(["GitHub"]);
  });

  test("自動解除の設定をスナップショットに含める", () => {
    const snapshot = createSettingsSnapshot({
      allWindows: false,
      autoGrouping: true,
      autoUngroup: true,
      autoUngroupMinutes: "15",
      ungroupExcludedNames: [" 作業中 ", "work", "work"],
      collapseMode: "expanded",
      urlComparison: "ignore-hash",
      rulePriorityMode: "custom-first",
      enabledRuleNames: [],
      customRules: [],
    });

    expect(snapshot.autoGrouping).toBe(true);
    expect(snapshot.autoUngroup).toBe(true);
    expect(snapshot.autoUngroupMinutes).toBe(15);
    expect(snapshot.ungroupExcludedNames).toEqual(["作業中", "work"]);

    const result = parseSettingsFile(serializeSettingsFile(snapshot), { groupRules: GROUP_RULES });
    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.autoGrouping]).toBe(true);
    expect(result.settings[STORAGE_KEYS.autoUngroup]).toBe(true);
    expect(result.settings[STORAGE_KEYS.autoUngroupMinutes]).toBe(15);
    expect(result.settings[STORAGE_KEYS.ungroupExcludedNames]).toEqual(["作業中", "work"]);
  });
});

describe("parseSettingsFile", () => {
  test("一部のキーだけでも受け付ける", () => {
    const result = parseSettingsFile(JSON.stringify({ urlComparison: "exact" }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(true);
    expect(result.settings).toEqual({ [STORAGE_KEYS.urlComparison]: "exact" });
  });

  test("空のオブジェクトは設定なしとして受け付ける", () => {
    expect(parseSettingsFile("{}", { groupRules: GROUP_RULES })).toEqual({ ok: true, settings: {} });
  });

  test("壊れた JSON は拒否する", () => {
    const result = parseSettingsFile("{", { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("JSONとして解析できません");
  });

  test("未知のトップレベルキーを拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ unknownSetting: true }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors).toContain("未知のキーです: unknownSetting");
  });

  test("version が異なる場合は拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ version: 2 }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("version");
  });

  test("型が違う設定値を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ allWindows: "true", collapseMode: 1 }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      "allWindows: 真偽値を指定してください",
      "collapseMode: expanded / collapsed / preserve のいずれかにしてください",
    ]);
  });

  test("mergeWindows を受け付ける", () => {
    const result = parseSettingsFile(JSON.stringify({ mergeWindows: true }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.mergeWindows]).toBe(true);
  });

  test("GitHub のグループ化モードを受け付ける", () => {
    const result = parseSettingsFile(JSON.stringify({ githubRepoGrouping: "repository" }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.githubRepoGrouping]).toBe("repository");
  });

  test("不正な GitHub のグループ化モードを拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ githubRepoGrouping: "owner" }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("githubRepoGrouping");
  });

  test("自動解除の設定を受け付ける", () => {
    const result = parseSettingsFile(
      JSON.stringify({
        autoGrouping: true,
        autoUngroup: true,
        autoUngroupMinutes: 45,
        ungroupExcludedNames: ["作業中", " work "],
      }),
      { groupRules: GROUP_RULES },
    );

    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.autoGrouping]).toBe(true);
    expect(result.settings[STORAGE_KEYS.autoUngroup]).toBe(true);
    expect(result.settings[STORAGE_KEYS.autoUngroupMinutes]).toBe(45);
    expect(result.settings[STORAGE_KEYS.ungroupExcludedNames]).toEqual(["作業中", "work"]);
  });

  test("自動解除の範囲外の分数を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ autoUngroupMinutes: 0 }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("autoUngroupMinutes");
  });

  test("自動解除の不正な型を拒否する", () => {
    const result = parseSettingsFile(
      JSON.stringify({ autoUngroup: "yes", ungroupExcludedNames: "work" }),
      { groupRules: GROUP_RULES },
    );

    expect(result.ok).toBe(false);
    expect(result.errors).toContain("autoUngroup: 真偽値を指定してください");
    expect(result.errors.some((error) => error.startsWith("ungroupExcludedNames"))).toBe(true);
  });

  test("collapseMode を受け付ける", () => {
    const result = parseSettingsFile(JSON.stringify({ collapseMode: "preserve" }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.collapseMode]).toBe("preserve");
  });

  test("不正な collapseMode を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ collapseMode: "always" }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("collapseMode");
  });

  test("旧 collapseGroups を collapseMode に読み替える", () => {
    const collapsed = parseSettingsFile(JSON.stringify({ collapseGroups: true }), { groupRules: GROUP_RULES });
    const expanded = parseSettingsFile(JSON.stringify({ collapseGroups: false }), { groupRules: GROUP_RULES });

    expect(collapsed.settings[STORAGE_KEYS.collapseMode]).toBe("collapsed");
    expect(expanded.settings[STORAGE_KEYS.collapseMode]).toBe("expanded");
  });

  test("collapseMode が指定されていれば collapseGroups より優先する", () => {
    const result = parseSettingsFile(
      JSON.stringify({ collapseGroups: true, collapseMode: "expanded" }),
      { groupRules: GROUP_RULES },
    );

    expect(result.settings[STORAGE_KEYS.collapseMode]).toBe("expanded");
  });

  test("未知の標準ルール名を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({ enabledRules: ["GitHub", "Unknown"] }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors).toContain("enabledRules: 未知のルール名です: Unknown");
  });

  test("許可されていない色を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [{ ...CUSTOM_RULES[0], color: "rainbow" }],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("customRules[0].color");
  });

  test("壊れた正規表現を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [{ ...CUSTOM_RULES[0], patterns: ["["] }],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("customRules[0].patterns");
  });

  test("重複したルール ID を拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [CUSTOM_RULES[0], CUSTOM_RULES[0]],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("重複しています"))).toBe(true);
  });

  test("名前のないルールを拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [{ ...CUSTOM_RULES[0], name: "  " }],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors).toContain("customRules[0].name: 空でない文字列にしてください");
  });

  test("ルール内の未知のキーを拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [{ ...CUSTOM_RULES[0], typoKey: true }],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors).toContain("customRules[0]: 未知のキーです: typoKey");
  });

  test("条件のないルールを拒否する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [{ id: "rule-a", name: "Empty", color: "red" }],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("Jira課題キー・Google Doc ID・URLパターンのいずれかを指定してください");
  });

  test("ルールの値を正規化して保存する", () => {
    const result = parseSettingsFile(JSON.stringify({
      customRules: [{
        id: "rule-a",
        name: "  Sprint 42  ",
        color: "red",
        issueKeys: ["abc-12"],
        patterns: [],
      }],
    }), { groupRules: GROUP_RULES });

    expect(result.ok).toBe(true);
    expect(result.settings[STORAGE_KEYS.customRules][0]).toMatchObject({
      id: "rule-a",
      name: "Sprint 42",
      color: "red",
      enabled: true,
      issueKeys: ["ABC-12"],
    });
  });
});

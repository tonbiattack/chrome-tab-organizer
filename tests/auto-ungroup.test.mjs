import { describe, expect, test } from "@jest/globals";
import {
  AUTO_UNGROUP_ALARM_NAME,
  DEFAULT_AUTO_UNGROUP_MINUTES,
  isGroupNameExcluded,
  normalizeAutoUngroupMinutes,
  normalizeExcludedNames,
  serializeExcludedNames,
} from "../src/auto-ungroup.mjs";

describe("normalizeAutoUngroupMinutes", () => {
  test("数値は 1〜1440 の整数に丸める", () => {
    expect(normalizeAutoUngroupMinutes(15)).toBe(15);
    expect(normalizeAutoUngroupMinutes("20")).toBe(20);
    expect(normalizeAutoUngroupMinutes(0)).toBe(1);
    expect(normalizeAutoUngroupMinutes(5000)).toBe(1440);
    expect(normalizeAutoUngroupMinutes(12.6)).toBe(13);
  });

  test("不正値は既定値にフォールバックする", () => {
    expect(normalizeAutoUngroupMinutes(undefined)).toBe(DEFAULT_AUTO_UNGROUP_MINUTES);
    expect(normalizeAutoUngroupMinutes("abc")).toBe(DEFAULT_AUTO_UNGROUP_MINUTES);
    expect(normalizeAutoUngroupMinutes(null)).toBe(DEFAULT_AUTO_UNGROUP_MINUTES);
    expect(normalizeAutoUngroupMinutes(NaN)).toBe(DEFAULT_AUTO_UNGROUP_MINUTES);
  });
});

describe("normalizeExcludedNames", () => {
  test("配列の前後空白を除去し、大文字小文字を無視して重複排除する", () => {
    expect(normalizeExcludedNames([" 作業中 ", "Work", "work", ""])).toEqual([
      "作業中",
      "Work",
    ]);
  });

  test("カンマ・改行区切りの文字列も受け付ける", () => {
    expect(normalizeExcludedNames("作業中, 一時\nwork")).toEqual([
      "作業中",
      "一時",
      "work",
    ]);
  });

  test("配列以外の値は空配列にする", () => {
    expect(normalizeExcludedNames(undefined)).toEqual([]);
    expect(normalizeExcludedNames(42)).toEqual([]);
  });
});

describe("isGroupNameExcluded", () => {
  test("前後空白と大文字小文字を無視して一致する", () => {
    expect(isGroupNameExcluded(" Work ", ["work"])).toBe(true);
    expect(isGroupNameExcluded("Work", ["  work  "])).toBe(true);
  });

  test("一致しなければ false", () => {
    expect(isGroupNameExcluded("GitHub", ["work"])).toBe(false);
  });

  test("タイトルが未設定のグループは除外しない", () => {
    expect(isGroupNameExcluded(undefined, ["", "work"])).toBe(false);
  });
});

describe("serializeExcludedNames", () => {
  test("カンマ区切りの文字列に戻す", () => {
    expect(serializeExcludedNames(["作業中", "一時"])).toBe("作業中, 一時");
    expect(serializeExcludedNames([])).toBe("");
  });
});

describe("AUTO_UNGROUP_ALARM_NAME", () => {
  test("拡張内で一意な名前を持つ", () => {
    expect(AUTO_UNGROUP_ALARM_NAME).toBe("tab-organizer-auto-ungroup");
  });
});

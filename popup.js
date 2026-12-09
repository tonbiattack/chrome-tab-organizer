import {
  loadStandardRules,
  removeDuplicateTabs,
  buildGroupPlanForWindow,
  buildMergedWindowPlan,
  mergeWindowsInto,
  applyGroupPlan,
  captureUndoSnapshot,
  clearUndoRecord,
  ungroupAllGroups,
  undoLastOperation,
  readUndoRecord,
} from "./src/tab-organizer.mjs";
import {
  AUTO_UNGROUP_ALARM_NAME,
  normalizeAutoUngroupMinutes,
  serializeExcludedNames,
} from "./src/auto-ungroup.mjs";
import { summarizeGroupPlans } from "./src/tab-organizer-planner.mjs";
import { describeUndoRecord } from "./src/tab-organizer-undo.mjs";
import {
  STORAGE_KEYS,
  ALLOWED_COLORS,
  getDefaultSettings,
  resolvePopupSettings,
  buildEnabledRulesForSave,
  getActiveRules as getActiveRulesFromState,
  getManagedRules as getManagedRulesFromState,
  moveCustomRule,
  extractJiraIssueKeys,
  mergeIssueKeys,
  extractGoogleDocIds,
  mergeDocIds,
  createPatternPreview,
  parseListInput,
  serializeCustomRules,
  parseImportedCustomRules,
  resolveCommandShortcuts,
} from "./src/popup-logic.mjs";
import {
  createSettingsSnapshot,
  parseSettingsFile,
  serializeSettingsFile,
} from "./src/settings-file.mjs";

const statusEl = document.getElementById("status");
const tabCountEl = document.getElementById("tabCount");
const btnDedupEl = document.getElementById("btnDedup");
const btnSortEl = document.getElementById("btnSort");
const btnSortAllWindowsEl = document.getElementById("btnSortAllWindows");
const btnUngroupAllEl = document.getElementById("btnUngroupAll");
const btnUndoEl = document.getElementById("btnUndo");
const shortcutRemoveDuplicatesEl = document.getElementById("shortcutRemoveDuplicates");
const shortcutGroupByDomainEl = document.getElementById("shortcutGroupByDomain");
const shortcutUngroupAllEl = document.getElementById("shortcutUngroupAll");
const ruleListEl = document.getElementById("ruleList");
const allWindowsEl = document.getElementById("allWindows");
const mergeWindowsEl = document.getElementById("mergeWindows");
const collapseModeEl = document.getElementById("collapseMode");
const autoGroupingEl = document.getElementById("autoGrouping");
const autoUngroupEl = document.getElementById("autoUngroup");
const autoUngroupMinutesEl = document.getElementById("autoUngroupMinutes");
const ungroupExcludedNamesEl = document.getElementById("ungroupExcludedNames");
const urlComparisonEl = document.getElementById("urlComparison");
const githubRepoGroupingEl = document.getElementById("githubRepoGrouping");
const rulePriorityModeEl = document.getElementById("rulePriorityMode");
const sortPreviewEl = document.getElementById("sortPreview");
const sortPreviewTitleEl = document.getElementById("sortPreviewTitle");
const sortPreviewListEl = document.getElementById("sortPreviewList");
const sortPreviewSummaryEl = document.getElementById("sortPreviewSummary");
const btnSortConfirmEl = document.getElementById("btnSortConfirm");
const btnSortCancelEl = document.getElementById("btnSortCancel");
const btnChooseSettingsFileEl = document.getElementById("btnChooseSettingsFile");
const btnReloadSettingsFileEl = document.getElementById("btnReloadSettingsFile");
const btnForgetSettingsFileEl = document.getElementById("btnForgetSettingsFile");
const btnExportSettingsFileEl = document.getElementById("btnExportSettingsFile");
const settingsFileStatusEl = document.getElementById("settingsFileStatus");

const GROUP_COLOR_HEX = {
  blue: "#1a73e8",
  cyan: "#00acc1",
  green: "#188038",
  grey: "#5f6368",
  orange: "#fa903e",
  pink: "#d01884",
  purple: "#9334e6",
  red: "#d93025",
  yellow: "#f9ab00",
};

let pendingSortPlans = null;
let pendingMerge = null;
const customRuleListEl = document.getElementById("customRuleList");
const customRuleFormEl = document.getElementById("customRuleForm");
const customRuleNameEl = document.getElementById("customRuleName");
const customRuleColorPaletteEl = document.getElementById("customRuleColorPalette");
const customRuleColorEl = document.getElementById("customRuleColor");
const customRulePatternsEl = document.getElementById("customRulePatterns");
const customRuleKeysEl = document.getElementById("customRuleKeys");
const customRuleDocIdsEl = document.getElementById("customRuleDocIds");
const fillJiraKeysEl = document.getElementById("fillJiraKeys");
const fillGoogleDocIdsEl = document.getElementById("fillGoogleDocIds");
const formTitleEl = document.getElementById("formTitle");
const customRuleSubmitEl = document.getElementById("customRuleSubmit");
const cancelRuleEditEl = document.getElementById("cancelRuleEdit");
const btnExportCustomRulesEl = document.getElementById("btnExportCustomRules");
const btnImportCustomRulesEl = document.getElementById("btnImportCustomRules");
const customRulesImportFileEl = document.getElementById("customRulesImportFile");
const RULE_COLORS = {
  blue: "#3b82f6",
  purple: "#a855f7",
  yellow: "#eab308",
  grey: "#6b7280",
  green: "#22c55e",
  teal: "#14b8a6",
  red: "#ef4444",
  orange: "#f97316",
  pink: "#ec4899",
  cyan: "#06b6d4",
};
const COLOR_LABELS = {
  blue: "Blue",
  cyan: "Cyan",
  green: "Green",
  grey: "Grey",
  orange: "Orange",
  pink: "Pink",
  purple: "Purple",
  red: "Red",
  yellow: "Yellow",
};

const STANDARD_RULES = await loadStandardRules();

let enabledRuleNames = new Set(STANDARD_RULES.map((rule) => rule.name));
let customRules = [];
let editingRuleId = null;

function showStatus(message, type = "success") {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
  setTimeout(() => {
    statusEl.className = "status";
  }, 3000);
}

function getActiveRules() {
  return getActiveRulesFromState(
    STANDARD_RULES,
    enabledRuleNames,
    customRules,
    rulePriorityModeEl.value,
    githubRepoGroupingEl.value,
  );
}

function getManagedRules() {
  return getManagedRulesFromState(STANDARD_RULES, customRules, githubRepoGroupingEl.value);
}

function getStorageArea() {
  return chrome?.storage?.local ?? null;
}

async function loadSettings() {
  const storage = getStorageArea();
  if (!storage) {
    allWindowsEl.checked = false;
    enabledRuleNames = new Set(STANDARD_RULES.map((rule) => rule.name));
    customRules = [];
    showStatus("設定保存が使えません。拡張を再読み込みしてください", "error");
    return;
  }

  const settings = await storage.get(getDefaultSettings(STANDARD_RULES));
  const resolvedSettings = resolvePopupSettings(settings, STANDARD_RULES);
  allWindowsEl.checked = resolvedSettings.allWindows;
  mergeWindowsEl.checked = resolvedSettings.mergeWindows;
  collapseModeEl.value = resolvedSettings.collapseMode;
  autoGroupingEl.checked = resolvedSettings.autoGrouping;
  autoUngroupEl.checked = resolvedSettings.autoUngroup;
  autoUngroupMinutesEl.value = String(resolvedSettings.autoUngroupMinutes);
  ungroupExcludedNamesEl.value = serializeExcludedNames(resolvedSettings.ungroupExcludedNames);
  urlComparisonEl.value = resolvedSettings.urlComparison;
  githubRepoGroupingEl.value = resolvedSettings.githubRepoGrouping;
  rulePriorityModeEl.value = resolvedSettings.rulePriorityMode;
  enabledRuleNames = resolvedSettings.enabledRuleNames;
  customRules = resolvedSettings.customRules;
}

async function saveAllWindowsSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.allWindows]: allWindowsEl.checked });
}

async function saveMergeWindowsSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.mergeWindows]: mergeWindowsEl.checked });
}

async function saveCollapseModeSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.collapseMode]: collapseModeEl.value });
}

async function saveAutoGroupingSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.autoGrouping]: autoGroupingEl.checked });
}

async function saveAutoUngroupSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  const minutes = normalizeAutoUngroupMinutes(autoUngroupMinutesEl.value);
  autoUngroupMinutesEl.value = String(minutes);
  await storage.set({
    [STORAGE_KEYS.autoUngroup]: autoUngroupEl.checked,
    [STORAGE_KEYS.autoUngroupMinutes]: minutes,
  });
}

async function saveUngroupExcludedNames() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({
    [STORAGE_KEYS.ungroupExcludedNames]: parseListInput(ungroupExcludedNamesEl.value),
  });
}

async function syncAutoUngroupAlarm() {
  if (!chrome?.alarms) {
    return;
  }

  if (autoUngroupEl.checked) {
    await chrome.alarms.create(AUTO_UNGROUP_ALARM_NAME, {
      delayInMinutes: normalizeAutoUngroupMinutes(autoUngroupMinutesEl.value),
    });
  } else {
    await chrome.alarms.clear(AUTO_UNGROUP_ALARM_NAME);
  }
}

async function saveUrlComparisonSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.urlComparison]: urlComparisonEl.value });
}

async function saveGithubRepoGroupingSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.githubRepoGrouping]: githubRepoGroupingEl.value });
}

async function saveRulePriorityModeSetting() {
  const storage = getStorageArea();
  if (!storage) return;
  await storage.set({ [STORAGE_KEYS.rulePriorityMode]: rulePriorityModeEl.value });
}

async function saveEnabledRules() {
  const storage = getStorageArea();
  if (!storage) {
    return;
  }

  await storage.set({
    [STORAGE_KEYS.enabledRules]: buildEnabledRulesForSave(enabledRuleNames, STANDARD_RULES),
  });
}

async function saveCustomRules() {
  const storage = getStorageArea();
  if (!storage) {
    return;
  }

  await storage.set({ [STORAGE_KEYS.customRules]: customRules });
}

function downloadTextFile(filename, content, mimeType = "application/json") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const SETTINGS_FILE_DB = "tab-organizer-settings-file";
const SETTINGS_FILE_STORE = "handles";
const SETTINGS_FILE_HANDLE_KEY = "settings";

let settingsFileHandle = null;

function openSettingsFileDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SETTINGS_FILE_DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SETTINGS_FILE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runSettingsFileStore(mode, operation) {
  const db = await openSettingsFileDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(SETTINGS_FILE_STORE, mode);
      const request = operation(transaction.objectStore(SETTINGS_FILE_STORE));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function saveSettingsFileHandle(handle) {
  await runSettingsFileStore("readwrite", (store) => store.put(handle, SETTINGS_FILE_HANDLE_KEY));
}

async function loadSettingsFileHandle() {
  return runSettingsFileStore("readonly", (store) => store.get(SETTINGS_FILE_HANDLE_KEY));
}

async function clearSettingsFileHandle() {
  await runSettingsFileStore("readwrite", (store) => store.delete(SETTINGS_FILE_HANDLE_KEY));
}

function setSettingsFileStatus(message, isError = false) {
  settingsFileStatusEl.textContent = message;
  settingsFileStatusEl.classList.toggle("error", isError);
}

async function refreshSettingsFileState() {
  const supported = typeof window.showOpenFilePicker === "function" && typeof indexedDB !== "undefined";
  btnChooseSettingsFileEl.disabled = !supported;
  if (!supported) {
    btnReloadSettingsFileEl.disabled = true;
    btnForgetSettingsFileEl.disabled = true;
    setSettingsFileStatus("この環境では外部設定ファイルを利用できません", true);
    return;
  }

  try {
    settingsFileHandle = await loadSettingsFileHandle();
  } catch {
    settingsFileHandle = null;
  }

  btnReloadSettingsFileEl.disabled = !settingsFileHandle;
  btnForgetSettingsFileEl.disabled = !settingsFileHandle;
  setSettingsFileStatus(
    settingsFileHandle
      ? `連携中: ${settingsFileHandle.name}`
      : "設定ファイルは未選択です。AI や CLI で編集した JSON を選択してください",
  );
}

async function applySettingsText(text, fileName) {
  const result = parseSettingsFile(text, { groupRules: STANDARD_RULES });
  if (!result.ok) {
    setSettingsFileStatus(`読み込みを中止しました: ${result.errors.slice(0, 3).join(" / ")}`, true);
    return false;
  }

  const storage = getStorageArea();
  if (!storage) {
    setSettingsFileStatus("設定保存が使えません。拡張を再読み込みしてください", true);
    return false;
  }

  await storage.set(result.settings);
  await loadSettings();
  await syncAutoUngroupAlarm();
  renderRules();
  renderCustomRules();
  await updateTabCount();
  setSettingsFileStatus(`${fileName} の設定を反映しました`);
  return true;
}

async function readSettingsFile(handle, { askPermission = false } = {}) {
  try {
    if (typeof handle.queryPermission === "function") {
      let permission = await handle.queryPermission({ mode: "read" });
      if (permission !== "granted" && askPermission) {
        permission = await handle.requestPermission({ mode: "read" });
      }

      if (permission !== "granted") {
        await clearSettingsFileHandle();
        settingsFileHandle = null;
        await refreshSettingsFileState();
        setSettingsFileStatus("ファイルへのアクセスが許可されませんでした。設定ファイルを選択し直してください", true);
        return;
      }
    }

    const file = await handle.getFile();
    await applySettingsText(await file.text(), file.name);
  } catch (error) {
    setSettingsFileStatus(`読み込みに失敗しました: ${error.message}`, true);
  }
}

async function chooseSettingsFile() {
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: "JSON", accept: { "application/json": [".json"] } }],
      multiple: false,
    });
    if (!handle) {
      return;
    }

    settingsFileHandle = handle;
    await saveSettingsFileHandle(handle);
    await refreshSettingsFileState();
    await readSettingsFile(handle, { askPermission: true });
  } catch (error) {
    if (error.name === "AbortError") {
      return;
    }
    setSettingsFileStatus(`ファイルを選択できませんでした: ${error.message}`, true);
  }
}

async function reloadSettingsFile() {
  if (!settingsFileHandle) {
    await refreshSettingsFileState();
    return;
  }
  await readSettingsFile(settingsFileHandle, { askPermission: true });
}

async function forgetSettingsFile() {
  await clearSettingsFileHandle();
  settingsFileHandle = null;
  await refreshSettingsFileState();
  setSettingsFileStatus("設定ファイルとの連携を解除しました");
}

function exportSettingsFile() {
  const snapshot = createSettingsSnapshot({
    allWindows: allWindowsEl.checked,
    mergeWindows: mergeWindowsEl.checked,
    autoGrouping: autoGroupingEl.checked,
    autoUngroup: autoUngroupEl.checked,
    autoUngroupMinutes: normalizeAutoUngroupMinutes(autoUngroupMinutesEl.value),
    ungroupExcludedNames: parseListInput(ungroupExcludedNamesEl.value),
    collapseMode: collapseModeEl.value,
    urlComparison: urlComparisonEl.value,
    githubRepoGrouping: githubRepoGroupingEl.value,
    rulePriorityMode: rulePriorityModeEl.value,
    enabledRuleNames,
    customRules,
  });
  downloadTextFile("tab-organizer-settings.json", serializeSettingsFile(snapshot));
  setSettingsFileStatus("現在の設定を書き出しました");
}


function renderRules() {
  ruleListEl.innerHTML = "";
  for (const rule of STANDARD_RULES) {
    const item = document.createElement("div");
    item.className = "rule-item";

    const label = document.createElement("label");
    label.className = "rule-label";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = enabledRuleNames.has(rule.name);
    checkbox.addEventListener("change", async () => {
      if (checkbox.checked) {
        enabledRuleNames.add(rule.name);
      } else {
        enabledRuleNames.delete(rule.name);
      }

      await saveEnabledRules();
    });

    const dot = document.createElement("span");
    dot.className = "rule-dot";
    dot.style.background = RULE_COLORS[rule.color] ?? "#9ca3af";

    const text = document.createElement("span");
    text.className = "rule-text";

    const name = document.createElement("span");
    name.className = "rule-name";
    name.textContent = rule.name;

    const patterns = document.createElement("span");
    patterns.className = "rule-patterns";
    patterns.textContent = rule.patterns.map((pattern) => pattern.source).join(", ");

    text.appendChild(name);
    text.appendChild(patterns);
    label.appendChild(checkbox);
    label.appendChild(dot);
    label.appendChild(text);
    item.appendChild(label);
    ruleListEl.appendChild(item);
  }
}

function renderCustomRules() {
  customRuleListEl.innerHTML = "";

  if (customRules.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "カスタムルールはまだありません";
    customRuleListEl.appendChild(empty);
    return;
  }

  for (const [index, rule] of customRules.entries()) {
    const item = document.createElement("div");
    item.className = "rule-item custom-rule-item";

    const label = document.createElement("label");
    label.className = "rule-label";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = rule.enabled;
    checkbox.addEventListener("change", async () => {
      rule.enabled = checkbox.checked;
      await saveCustomRules();
    });

    const dot = document.createElement("span");
    dot.className = "rule-dot";
    dot.style.background = RULE_COLORS[rule.color] ?? "#9ca3af";

    const text = document.createElement("span");
    text.className = "rule-text";

    const name = document.createElement("span");
    name.className = "rule-name";
    name.textContent = rule.name;

    const meta = document.createElement("span");
    meta.className = "rule-patterns";
    meta.textContent = createPatternPreview(rule);

    text.appendChild(name);
    text.appendChild(meta);
    const priority = document.createElement("span");
    priority.className = "rule-priority";
    priority.textContent = String(index + 1);

    label.appendChild(checkbox);
    label.appendChild(priority);
    label.appendChild(dot);
    label.appendChild(text);

    const actions = document.createElement("div");
    actions.className = "rule-actions";

    const upButton = document.createElement("button");
    upButton.type = "button";
    upButton.className = "rule-move";
    upButton.textContent = "↑";
    upButton.title = "優先度を上げる";
    upButton.disabled = index === 0;
    upButton.addEventListener("click", async () => {
      customRules = moveCustomRule(customRules, rule.id, -1);
      await saveCustomRules();
      renderCustomRules();
    });

    const downButton = document.createElement("button");
    downButton.type = "button";
    downButton.className = "rule-move";
    downButton.textContent = "↓";
    downButton.title = "優先度を下げる";
    downButton.disabled = index === customRules.length - 1;
    downButton.addEventListener("click", async () => {
      customRules = moveCustomRule(customRules, rule.id, 1);
      await saveCustomRules();
      renderCustomRules();
    });

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "rule-edit";
    editButton.textContent = "編集";
    editButton.addEventListener("click", () => {
      populateFormWithRule(rule);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "rule-delete";
    deleteButton.textContent = "削除";
    deleteButton.addEventListener("click", async () => {
      if (editingRuleId === rule.id) resetCustomRuleForm();
      customRules = customRules.filter((customRule) => customRule.id !== rule.id);
      await saveCustomRules();
      renderCustomRules();
    });

    actions.appendChild(upButton);
    actions.appendChild(downButton);
    actions.appendChild(editButton);
    actions.appendChild(deleteButton);
    item.appendChild(label);
    item.appendChild(actions);
    customRuleListEl.appendChild(item);
  }
}

function setSelectedCustomRuleColor(color) {
  const selectedColor = ALLOWED_COLORS.includes(color) ? color : "blue";
  customRuleColorEl.value = selectedColor;

  const colorButtons = customRuleColorPaletteEl.querySelectorAll(".color-chip");
  for (const button of colorButtons) {
    const isSelected = button.dataset.color === selectedColor;
    button.classList.toggle("is-selected", isSelected);
    button.setAttribute("aria-checked", String(isSelected));
  }
}

function renderColorPalette() {
  customRuleColorPaletteEl.innerHTML = "";

  for (const color of ALLOWED_COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "color-chip";
    button.dataset.color = color;
    button.setAttribute("role", "radio");
    button.setAttribute("aria-label", `${COLOR_LABELS[color] ?? color} を選択`);

    const swatch = document.createElement("span");
    swatch.className = "color-chip-swatch";
    swatch.style.background = RULE_COLORS[color] ?? "#9ca3af";

    const label = document.createElement("span");
    label.textContent = COLOR_LABELS[color] ?? color;

    button.appendChild(swatch);
    button.appendChild(label);
    button.addEventListener("click", () => {
      setSelectedCustomRuleColor(color);
    });

    customRuleColorPaletteEl.appendChild(button);
  }

  setSelectedCustomRuleColor(customRuleColorEl.value || "blue");
}

function resetCustomRuleForm() {
  customRuleFormEl.reset();
  setSelectedCustomRuleColor("blue");
  editingRuleId = null;
  formTitleEl.textContent = "ルール追加";
  customRuleSubmitEl.textContent = "カスタムルールを追加";
  cancelRuleEditEl.hidden = true;
}

function populateFormWithRule(rule) {
  editingRuleId = rule.id;
  customRuleNameEl.value = rule.name;
  setSelectedCustomRuleColor(rule.color);
  customRuleKeysEl.value = (rule.issueKeys ?? []).join(", ");
  customRuleDocIdsEl.value = (rule.docIds ?? []).join(", ");
  customRulePatternsEl.value = (rule.patterns ?? []).join("\n");

  formTitleEl.textContent = "ルール編集";
  customRuleSubmitEl.textContent = "カスタムルールを更新";
  cancelRuleEditEl.hidden = false;
  customRuleFormEl.scrollIntoView({ behavior: "smooth" });
}

function buildCustomRuleFromForm() {
  const name = customRuleNameEl.value.trim();
  if (!name) {
    throw new Error("グループ名を入力してください");
  }

  const color = customRuleColorEl.value;
  if (!ALLOWED_COLORS.includes(color)) {
    throw new Error("使用できない色です");
  }

  const base = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    color,
    enabled: true,
  };

  const issueKeys = parseListInput(customRuleKeysEl.value)
    .map((key) => key.toUpperCase())
    .filter((key) => /^[A-Z][A-Z0-9_]*-\d+$/.test(key));

  const docIds = parseListInput(customRuleDocIdsEl.value)
    .filter((id) => /^[-_a-zA-Z0-9]{25,}$/.test(id));

  const patterns = parseListInput(customRulePatternsEl.value);

  for (const pattern of patterns) {
    try {
      new RegExp(pattern, "i");
    } catch {
      throw new Error(`無効な正規表現です: ${pattern}`);
    }
  }

  if (issueKeys.length === 0 && docIds.length === 0 && patterns.length === 0) {
    throw new Error("Jira課題キー、Google Doc ID、またはURLパターンを1件以上入力してください");
  }

  return { ...base, issueKeys, docIds, patterns };
}

async function getTargetTabs(allWindows = allWindowsEl.checked) {
  return chrome.tabs.query(allWindows ? {} : { currentWindow: true });
}

// 拡張ポップアップ自身のウィンドウを統合先にしないよう、通常ウィンドウを明示的に選ぶ。
async function resolveTargetWindow() {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTab) {
    const window = await chrome.windows.get(activeTab.windowId);
    if (window.type === "normal") {
      return window;
    }
  }

  const current = await chrome.windows.getCurrent();
  if (current.type === "normal") {
    return current;
  }

  const focused = await chrome.windows.getLastFocused();
  if (focused.type === "normal") {
    return focused;
  }

  throw new Error("通常の Chrome ウィンドウが見つかりません");
}

async function refreshUndoButton() {
  const record = await readUndoRecord();
  const label = describeUndoRecord(record);
  if (!label) {
    btnUndoEl.hidden = true;
    return;
  }

  btnUndoEl.hidden = false;
  btnUndoEl.querySelector(".btn-label").textContent = label;
}

async function updateTabCount() {
  const tabs = await getTargetTabs();
  if (allWindowsEl.checked) {
    const windowCount = new Set(tabs.map((t) => t.windowId)).size;
    tabCountEl.textContent = `${tabs.length} タブ (${windowCount} ウィンドウ)`;
  } else {
    tabCountEl.textContent = `${tabs.length} タブ`;
  }
}

async function renderCommandShortcuts() {
  if (!chrome?.commands?.getAll) {
    return;
  }

  const shortcuts = resolveCommandShortcuts(await chrome.commands.getAll());
  const shortcutElements = {
    "remove-duplicates": shortcutRemoveDuplicatesEl,
    "group-by-domain": shortcutGroupByDomainEl,
    "ungroup-all-managed": shortcutUngroupAllEl,
  };

  for (const [commandName, element] of Object.entries(shortcutElements)) {
    const shortcut = shortcuts[commandName];
    if (!shortcut) {
      element.hidden = true;
      continue;
    }

    element.textContent = shortcut;
    element.hidden = false;
  }
}

async function init() {
  await loadSettings();
  await updateTabCount();
  await renderCommandShortcuts();
  await refreshUndoButton();
  renderColorPalette();
  renderRules();
  renderCustomRules();
  resetCustomRuleForm();
  await refreshSettingsFileState();
}

allWindowsEl.addEventListener("change", async () => {
  await saveAllWindowsSetting();
  await updateTabCount();
});

collapseModeEl.addEventListener("change", saveCollapseModeSetting);

mergeWindowsEl.addEventListener("change", saveMergeWindowsSetting);

autoGroupingEl.addEventListener("change", saveAutoGroupingSetting);

autoUngroupEl.addEventListener("change", async () => {
  await saveAutoUngroupSetting();
  await syncAutoUngroupAlarm();
});

autoUngroupMinutesEl.addEventListener("change", async () => {
  await saveAutoUngroupSetting();
  if (autoUngroupEl.checked) {
    await syncAutoUngroupAlarm();
  }
});

ungroupExcludedNamesEl.addEventListener("change", saveUngroupExcludedNames);

urlComparisonEl.addEventListener("change", saveUrlComparisonSetting);

githubRepoGroupingEl.addEventListener("change", saveGithubRepoGroupingSetting);

rulePriorityModeEl.addEventListener("change", saveRulePriorityModeSetting);

btnUngroupAllEl.addEventListener("click", async () => {
  try {
    const { ungroupedCount } = await ungroupAllGroups(allWindowsEl.checked, {
      excludeNames: parseListInput(ungroupExcludedNamesEl.value),
    });
    if (ungroupedCount === 0) {
      showStatus("解除するグループはありませんでした", "success");
    } else {
      showStatus(`${ungroupedCount} 件のグループを解除しました`, "success");
    }
  } catch (e) {
    showStatus(`エラー: ${e.message}`, "error");
  }
});

document.getElementById("btnCheckAll").addEventListener("click", async () => {
  enabledRuleNames = new Set(STANDARD_RULES.map((rule) => rule.name));
  await saveEnabledRules();
  renderRules();
});

document.getElementById("btnUncheckAll").addEventListener("click", async () => {
  enabledRuleNames = new Set();
  await saveEnabledRules();
  renderRules();
});

cancelRuleEditEl.addEventListener("click", resetCustomRuleForm);

btnExportCustomRulesEl.addEventListener("click", () => {
  if (customRules.length === 0) {
    showStatus("エクスポートするカスタムルールがありません", "error");
    return;
  }

  const content = serializeCustomRules(customRules);
  downloadTextFile("tab-organizer-custom-rules.json", content);
  showStatus(`${customRules.length} 件のカスタムルールをエクスポートしました`, "success");
});

btnImportCustomRulesEl.addEventListener("click", () => {
  customRulesImportFileEl.click();
});

btnChooseSettingsFileEl.addEventListener("click", chooseSettingsFile);

btnReloadSettingsFileEl.addEventListener("click", reloadSettingsFile);

btnForgetSettingsFileEl.addEventListener("click", forgetSettingsFile);

btnExportSettingsFileEl.addEventListener("click", exportSettingsFile);

customRulesImportFileEl.addEventListener("change", async () => {
  const [file] = customRulesImportFileEl.files ?? [];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const importedRules = parseImportedCustomRules(text);
    customRules = importedRules;
    if (editingRuleId && !customRules.some((rule) => rule.id === editingRuleId)) {
      resetCustomRuleForm();
    }
    await saveCustomRules();
    renderCustomRules();
    showStatus(`${customRules.length} 件のカスタムルールをインポートしました`, "success");
  } catch (error) {
    showStatus(`エラー: ${error.message}`, "error");
  } finally {
    customRulesImportFileEl.value = "";
  }
});

customRuleFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const customRule = buildCustomRuleFromForm();

    if (editingRuleId) {
      const index = customRules.findIndex((r) => r.id === editingRuleId);
      if (index === -1) throw new Error("編集対象のルールが見つかりませんでした");
      if (customRules.some((r) => r.name === customRule.name && r.id !== editingRuleId)) {
        throw new Error("同じグループ名のカスタムルールは追加できません");
      }
      customRules[index] = { ...customRule, id: editingRuleId, enabled: customRules[index].enabled };
      await saveCustomRules();
      renderCustomRules();
      resetCustomRuleForm();
      showStatus(`カスタムルール「${customRule.name}」を更新しました`, "success");
    } else {
      if (customRules.some((rule) => rule.name === customRule.name)) {
        throw new Error("同じグループ名のカスタムルールは追加できません");
      }
      customRules.push(customRule);
      await saveCustomRules();
      renderCustomRules();
      resetCustomRuleForm();
      showStatus(`カスタムルール「${customRule.name}」を追加しました`, "success");
    }
  } catch (error) {
    showStatus(`エラー: ${error.message}`, "error");
  }
});

fillJiraKeysEl.addEventListener("click", async () => {
  try {
    const tabs = await getTargetTabs();
    const issueKeys = [...new Set(tabs.flatMap((tab) => extractJiraIssueKeys(tab.url)))];

    if (issueKeys.length === 0) {
      showStatus("現在の対象タブから Jira 課題キーを見つけられませんでした", "error");
      return;
    }

    customRuleKeysEl.value = mergeIssueKeys(customRuleKeysEl.value, issueKeys);
    showStatus(`${issueKeys.length} 件の Jira 課題キーを入力欄に追加しました`, "success");
  } catch (error) {
    showStatus(`エラー: ${error.message}`, "error");
  }
});

fillGoogleDocIdsEl.addEventListener("click", async () => {
  try {
    const tabs = await getTargetTabs();
    const docIds = [...new Set(tabs.flatMap((tab) => extractGoogleDocIds(tab.url)))];

    if (docIds.length === 0) {
      showStatus("現在の対象タブから Google Doc ID を見つけられませんでした", "error");
      return;
    }

    customRuleDocIdsEl.value = mergeDocIds(customRuleDocIdsEl.value, docIds);
    showStatus(`${docIds.length} 件の Google Doc ID を入力欄に追加しました`, "success");
  } catch (error) {
    showStatus(`エラー: ${error.message}`, "error");
  }
});

btnDedupEl.addEventListener("click", async () => {
  const tabs = await getTargetTabs();
  try {
    const { removed } = await removeDuplicateTabs(tabs, {
      urlComparison: urlComparisonEl.value,
      recordUndo: true,
    });
    if (removed === 0) {
      showStatus("重複タブはありませんでした", "success");
    } else {
      showStatus(`${removed} 件の重複タブを削除しました`, "success");
    }
    await updateTabCount();
  } catch (e) {
    showStatus(`エラー: ${e.message}`, "error");
  } finally {
    await refreshUndoButton();
  }
});

function hideSortPreview() {
  pendingSortPlans = null;
  pendingMerge = null;
  sortPreviewEl.hidden = true;
  sortPreviewListEl.textContent = "";
  sortPreviewSummaryEl.textContent = "";
}

function renderSortPreview(windowPlans, merge = null) {
  const summary = summarizeGroupPlans(windowPlans);
  sortPreviewListEl.textContent = "";

  for (const group of summary.groups) {
    const row = document.createElement("div");
    row.className = "sort-preview-group";

    const dot = document.createElement("span");
    dot.className = "sort-preview-dot";
    dot.style.background = GROUP_COLOR_HEX[group.color] ?? "#9ca3af";

    const name = document.createElement("span");
    name.textContent = group.name;

    const count = document.createElement("span");
    count.className = "sort-preview-count";
    count.textContent = `${group.tabCount} タブ`;

    row.append(dot, name, count);
    sortPreviewListEl.append(row);
  }

  const windowLabel = merge
    ? `${merge.sourceWindowCount + 1} ウィンドウを1つに統合 / `
    : summary.windowCount > 1
      ? `${summary.windowCount} ウィンドウ / `
      : "";
  const undoNote = merge ? "。ウィンドウ統合は元に戻せません" : "";
  sortPreviewSummaryEl.textContent = summary.groupCount === 0
    ? `${windowLabel}グループは作られません（並び替えのみ・移動 ${summary.movedTabCount} 件）${undoNote}`
    : `${windowLabel}${summary.groupCount} グループ / 移動 ${summary.movedTabCount} 件${undoNote}`;

  sortPreviewEl.hidden = false;
}

async function buildSortPlans(allWindows = allWindowsEl.checked) {
  const tabs = await getTargetTabs(allWindows);
  const windowIds = [...new Set(tabs.map((tab) => tab.windowId))];
  const options = {
    collapseMode: collapseModeEl.value,
    managedRules: getManagedRules(),
  };
  const plans = [];
  for (const windowId of windowIds) {
    plans.push(await buildGroupPlanForWindow(windowId, getActiveRules(), options));
  }
  return plans;
}

async function previewSort(allWindows, { merge = false } = {}) {
  try {
    let plans;
    let mergeInfo = null;
    if (merge) {
      const targetWindow = await resolveTargetWindow();
      const plan = await buildMergedWindowPlan(targetWindow.id, getActiveRules(), {
        collapseMode: collapseModeEl.value,
        managedRules: getManagedRules(),
      });
      plans = [plan];
      if (plan.sourceWindowCount > 0) {
        mergeInfo = { windowId: targetWindow.id, sourceWindowCount: plan.sourceWindowCount };
        sortPreviewTitleEl.textContent = `整理のプレビュー（${plan.sourceWindowCount + 1} ウィンドウを1つに統合）`;
      } else {
        sortPreviewTitleEl.textContent = "整理のプレビュー（対象ウィンドウは1つです）";
      }
    } else {
      plans = await buildSortPlans(allWindows);
      sortPreviewTitleEl.textContent = allWindows
        ? "整理のプレビュー（すべてのウィンドウ）"
        : "整理のプレビュー";
    }

    pendingSortPlans = plans;
    pendingMerge = mergeInfo;
    renderSortPreview(plans, mergeInfo);
    showStatus("内容を確認して「整理を実行」を押してください", "success");
  } catch (e) {
    pendingSortPlans = null;
    pendingMerge = null;
    showStatus(`エラー: ${e.message}`, "error");
  }
}

btnSortEl.addEventListener("click", () => previewSort(allWindowsEl.checked, {
  merge: allWindowsEl.checked && mergeWindowsEl.checked,
}));

btnSortAllWindowsEl.addEventListener("click", () => previewSort(true, {
  merge: mergeWindowsEl.checked,
}));

btnSortCancelEl.addEventListener("click", () => {
  hideSortPreview();
  showStatus("整理をキャンセルしました", "success");
});

btnSortConfirmEl.addEventListener("click", async () => {
  const plans = pendingSortPlans;
  if (!plans) {
    return;
  }

  btnSortConfirmEl.disabled = true;
  try {
    let groupCount = 0;

    if (pendingMerge) {
      const { windowId, sourceWindowCount } = pendingMerge;
      // ウィンドウの統合は元に戻せないため、以前の Undo 履歴を破棄してから実行する。
      await clearUndoRecord();
      await mergeWindowsInto(windowId);
      const mergedPlan = await buildGroupPlanForWindow(windowId, getActiveRules(), {
        collapseMode: collapseModeEl.value,
        managedRules: getManagedRules(),
      });
      groupCount = (await applyGroupPlan(mergedPlan)).groupCount;
      showStatus(`${sourceWindowCount + 1} ウィンドウを1つに統合し、${groupCount} グループに整理しました`, "success");
    } else {
      await captureUndoSnapshot(plans.flatMap((windowPlan) => windowPlan.tabs), "sort");
      for (const plan of plans) {
        groupCount += (await applyGroupPlan(plan)).groupCount;
      }

      const summary = summarizeGroupPlans(plans);
      if (summary.windowCount > 1) {
        showStatus(`${summary.windowCount} ウィンドウを ${groupCount} グループに整理しました`, "success");
      } else {
        showStatus(`${groupCount} グループに整理しました`, "success");
      }
    }

    hideSortPreview();
    if (autoUngroupEl.checked && groupCount > 0) {
      await syncAutoUngroupAlarm();
    }
    await updateTabCount();
  } catch (e) {
    showStatus(`エラー: ${e.message}`, "error");
  } finally {
    btnSortConfirmEl.disabled = false;
    await refreshUndoButton();
  }
});

btnUndoEl.addEventListener("click", async () => {
  try {
    const result = await undoLastOperation();
    if (!result.ok) {
      showStatus("元に戻せる操作がありません（履歴は5分で失効します）", "error");
      return;
    }

    let message = `元に戻しました（タブ ${result.restoredTabs} 件 / グループ ${result.restoredGroups} 件）`;
    if (result.createdTabs > 0) {
      message += `。うち ${result.createdTabs} 件は URL から開き直したため入力内容は復元されません`;
    }
    if (result.partialFailure) {
      message += `。一部失敗: ${result.errors[0]}`;
    }
    showStatus(message, result.partialFailure ? "error" : "success");
    await updateTabCount();
  } catch (e) {
    showStatus(`エラー: ${e.message}`, "error");
  } finally {
    await refreshUndoButton();
  }
});

init();

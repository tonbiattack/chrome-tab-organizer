import {
  loadStandardRules,
  removeDuplicateTabs,
  sortAllWindowsTabs,
  sortAndGroupTabs,
  ungroupAllGroups,
} from "./src/tab-organizer.mjs";
import { createAutoGroupController } from "./src/auto-grouping.mjs";
import {
  AUTO_UNGROUP_ALARM_NAME,
  normalizeAutoUngroupMinutes,
} from "./src/auto-ungroup.mjs";
import {
  buildActiveRules,
  buildManagedRules,
} from "./src/tab-organizer-core.mjs";
import {
  getDefaultSettings,
  resolvePopupSettings,
} from "./src/popup-logic.mjs";

async function loadSettings(standardRules) {
  const settings = await chrome.storage.local.get(getDefaultSettings(standardRules));
  return resolvePopupSettings(settings, standardRules);
}

async function scheduleAutoUngroup(settings) {
  if (!settings.autoUngroup) {
    return;
  }

  await chrome.alarms.create(AUTO_UNGROUP_ALARM_NAME, {
    delayInMinutes: normalizeAutoUngroupMinutes(settings.autoUngroupMinutes),
  });
}

chrome.commands.onCommand.addListener(async (command) => {
  const standardRules = await loadStandardRules();
  const settings = await loadSettings(standardRules);
  const { allWindows, collapseMode, enabledRuleNames, customRules, urlComparison, rulePriorityMode, githubRepoGrouping } = settings;
  const tabs = await chrome.tabs.query(allWindows ? {} : { currentWindow: true });

  if (command === "remove-duplicates") {
    await removeDuplicateTabs(tabs, {
      urlComparison,
      recordUndo: true,
    });
  } else if (command === "group-by-domain") {
    const activeRules = buildActiveRules({ standardRules, customRules, enabledRuleNames, rulePriorityMode, githubRepoGrouping });
    const managedRules = buildManagedRules({ standardRules, customRules, githubRepoGrouping });
    const result = await sortAllWindowsTabs(tabs, activeRules, {
      collapseMode,
      managedRules,
      recordUndo: true,
    });
    if (result.groupCount > 0) {
      await scheduleAutoUngroup(settings);
    }
  } else if (command === "ungroup-all-managed") {
    await ungroupAllGroups(allWindows, {
      excludeNames: settings.ungroupExcludedNames,
    });
  }
});

async function runAutoGroup(windowId) {
  const standardRules = await loadStandardRules();
  const settings = await loadSettings(standardRules);
  if (!settings.autoGrouping) {
    return;
  }

  const tabs = await chrome.tabs.query({ windowId });
  if (tabs.length < 2) {
    return;
  }

  const activeRules = buildActiveRules({
    standardRules,
    customRules: settings.customRules,
    enabledRuleNames: settings.enabledRuleNames,
    rulePriorityMode: settings.rulePriorityMode,
    githubRepoGrouping: settings.githubRepoGrouping,
  });
  const managedRules = buildManagedRules({
    standardRules,
    customRules: settings.customRules,
    githubRepoGrouping: settings.githubRepoGrouping,
  });

  const result = await sortAndGroupTabs(tabs, windowId, activeRules, {
    collapseMode: settings.collapseMode,
    managedRules,
  });
  if (result.groupCount > 0) {
    await scheduleAutoUngroup(settings);
  }
}

const autoGroupController = createAutoGroupController({ run: runAutoGroup });

async function runAutoUngroup() {
  const standardRules = await loadStandardRules();
  const settings = await loadSettings(standardRules);
  if (!settings.autoUngroup) {
    return;
  }

  const managedRules = buildManagedRules({
    standardRules,
    customRules: settings.customRules,
    githubRepoGrouping: settings.githubRepoGrouping,
  });
  await ungroupAllGroups(true, {
    excludeNames: settings.ungroupExcludedNames,
    managedRules,
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTO_UNGROUP_ALARM_NAME) {
    void runAutoUngroup();
  }
});

async function restoreAutoUngroupAlarm() {
  const standardRules = await loadStandardRules();
  const settings = await loadSettings(standardRules);
  await scheduleAutoUngroup(settings);
}

chrome.runtime.onStartup.addListener(() => {
  void restoreAutoUngroupAlarm();
});

chrome.runtime.onInstalled.addListener(() => {
  void restoreAutoUngroupAlarm();
});

chrome.tabs.onCreated.addListener((tab) => {
  if (typeof tab?.windowId === "number") {
    autoGroupController.schedule(tab.windowId);
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (!changeInfo.url && changeInfo.status !== "complete") {
    return;
  }
  if (typeof tab?.windowId === "number") {
    autoGroupController.schedule(tab.windowId);
  }
});

chrome.windows.onRemoved.addListener((windowId) => {
  autoGroupController.cancel(windowId);
});

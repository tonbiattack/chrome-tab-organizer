import {
  loadStandardRules,
  removeDuplicateTabs,
  sortAllWindowsTabs,
  sortAndGroupTabs,
  ungroupAllTabs,
} from "./src/tab-organizer.mjs";
import { createAutoGroupController } from "./src/auto-grouping.mjs";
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

chrome.commands.onCommand.addListener(async (command) => {
  const standardRules = await loadStandardRules();
  const { allWindows, collapseGroups, enabledRuleNames, customRules, urlComparison, rulePriorityMode, githubRepoGrouping } = await loadSettings(standardRules);
  const tabs = await chrome.tabs.query(allWindows ? {} : { currentWindow: true });

  if (command === "remove-duplicates") {
    await removeDuplicateTabs(tabs, {
      urlComparison,
      recordUndo: true,
    });
  } else if (command === "group-by-domain") {
    const activeRules = buildActiveRules({ standardRules, customRules, enabledRuleNames, rulePriorityMode, githubRepoGrouping });
    const managedRules = buildManagedRules({ standardRules, customRules, githubRepoGrouping });
    await sortAllWindowsTabs(tabs, activeRules, {
      collapseMode: collapseGroups ? "collapsed" : "expanded",
      managedRules,
      recordUndo: true,
    });
  } else if (command === "ungroup-all-managed") {
    const managedRules = buildManagedRules({ standardRules, customRules, githubRepoGrouping });
    await ungroupAllTabs(allWindows, managedRules);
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

  await sortAndGroupTabs(tabs, windowId, activeRules, {
    collapseMode: settings.collapseGroups ? "collapsed" : "expanded",
    managedRules,
  });
}

const autoGroupController = createAutoGroupController({ run: runAutoGroup });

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

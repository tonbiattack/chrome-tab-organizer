import {
  loadStandardRules,
  removeDuplicateTabs,
  sortAllWindowsTabs,
  ungroupAllTabs,
} from "./src/tab-organizer.mjs";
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
  const { allWindows, collapseGroups, enabledRuleNames, customRules, urlComparison, rulePriorityMode } = await loadSettings(standardRules);
  const tabs = await chrome.tabs.query(allWindows ? {} : { currentWindow: true });

  if (command === "remove-duplicates") {
    await removeDuplicateTabs(tabs, {
      urlComparison,
      recordUndo: true,
    });
  } else if (command === "group-by-domain") {
    const activeRules = buildActiveRules({ standardRules, customRules, enabledRuleNames, rulePriorityMode });
    const managedRules = buildManagedRules({ standardRules, customRules });
    await sortAllWindowsTabs(tabs, activeRules, {
      collapseMode: collapseGroups ? "collapsed" : "expanded",
      managedRules,
      recordUndo: true,
    });
  } else if (command === "ungroup-all-managed") {
    const managedRules = buildManagedRules({ standardRules, customRules });
    await ungroupAllTabs(allWindows, managedRules);
  }
});

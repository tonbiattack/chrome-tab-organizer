import {
  loadStandardRules,
  removeDuplicateTabs,
  sortAndGroupTabs,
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

function groupTabsByWindow(tabs) {
  const map = new Map();
  for (const tab of tabs) {
    if (!map.has(tab.windowId)) map.set(tab.windowId, []);
    map.get(tab.windowId).push(tab);
  }
  return map;
}

chrome.commands.onCommand.addListener(async (command) => {
  const standardRules = await loadStandardRules();
  const { allWindows, collapseGroups, enabledRuleNames, customRules } = await loadSettings(standardRules);
  const tabs = await chrome.tabs.query(allWindows ? {} : { currentWindow: true });

  if (command === "remove-duplicates") {
    await removeDuplicateTabs(tabs, { protectPinned: false, protectActive: false });
  } else if (command === "group-by-domain") {
    const activeRules = buildActiveRules({ standardRules, customRules, enabledRuleNames });
    const managedRules = buildManagedRules({ standardRules, customRules });
    const windowsMap = groupTabsByWindow(tabs);
    for (const [windowId, windowTabs] of windowsMap) {
      await sortAndGroupTabs(windowTabs, windowId, activeRules, {
        collapseMode: collapseGroups ? "collapsed" : "expanded",
        managedRules,
      });
    }
  } else if (command === "ungroup-all-managed") {
    const managedRules = buildManagedRules({ standardRules, customRules });
    await ungroupAllTabs(allWindows, managedRules);
  }
});

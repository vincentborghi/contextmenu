// Background service worker coordinating context menu modules.

import { STORAGE_KEYS, ensureDefaultSearches } from "../shared/storage.js";
import { handleSearchMenuClick, registerSearchMenus } from "./search_menu.js";

// Serialize menu rebuilds to prevent duplicate ID errors on rapid updates.
let rebuildQueue = Promise.resolve();

function removeAllMenus() {
  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      if (chrome.runtime.lastError) {
        console.error("Failed to clear context menus:", chrome.runtime.lastError.message);
      }
      resolve();
    });
  });
}

function rebuildContextMenus() {
  rebuildQueue = rebuildQueue
    .then(async () => {
      await removeAllMenus();
      await registerSearchMenus();
      // Future context menu feature modules can be registered here.
    })
    .catch((err) => {
      console.error("Error rebuilding context menus:", err);
    });

  return rebuildQueue;
}

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaultSearches()
    .then(() => rebuildContextMenus())
    .catch((err) => {
      console.error("Error during extension initialization:", err);
    });
});

chrome.runtime.onStartup.addListener(() => {
  rebuildContextMenus();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.SEARCH_ENGINES)) {
    rebuildContextMenus();
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  handleSearchMenuClick(info, tab).catch((err) => {
    console.error("Error handling context menu click:", err);
  });
});

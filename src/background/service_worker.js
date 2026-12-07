// Background service worker coordinating context menu modules and message handlers.

import {
  STORAGE_KEYS,
  TRANSLATE_POSITIONS,
  ensureDefaultSearches,
  getTranslateSettings
} from "../shared/storage.js";
import {
  OPTIONS_MENU_ID,
  executeSearchById,
  handleSearchMenuClick,
  registerSearchMenus
} from "./search_menu.js";
import { handleTranslateMenuClick, registerTranslateMenuItem } from "./translate_menu.js";
import { translateText } from "./translate_service.js";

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
      const translateSettings = await getTranslateSettings();
      const pos = translateSettings.position;

      if (pos === TRANSLATE_POSITIONS.TOP) {
        await registerTranslateMenuItem(null);
        await registerSearchMenus();
      } else if (pos === TRANSLATE_POSITIONS.BOTTOM) {
        await registerSearchMenus();
        await registerTranslateMenuItem(null);
      } else if (pos === TRANSLATE_POSITIONS.INSIDE_SEARCH_TOP) {
        await registerSearchMenus({ translateInside: "top" });
      } else if (pos === TRANSLATE_POSITIONS.INSIDE_SEARCH_BOTTOM) {
        await registerSearchMenus({ translateInside: "bottom" });
      } else {
        await registerSearchMenus();
      }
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
  if (areaName !== "sync") {
    return;
  }
  if (
    Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.SEARCH_ENGINES) ||
    Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.TRANSLATE_SETTINGS)
  ) {
    rebuildContextMenus();
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (String(info.menuItemId ?? "") === OPTIONS_MENU_ID) {
    chrome.runtime.openOptionsPage();
    return;
  }

  handleTranslateMenuClick(info, tab)
    .then((handled) => {
      if (!handled) {
        return handleSearchMenuClick(info, tab);
      }
      return true;
    })
    .catch((err) => {
      console.error("Error handling context menu click:", err);
    });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") {
    return false;
  }

  if (message.type === "EXECUTE_SEARCH_ACTION") {
    executeSearchById(
      message.searchId,
      {
        selectionText: message.selectionText,
        pageUrl: message.pageUrl,
        pageTitle: message.pageTitle,
        incognito: Boolean(message.incognito)
      },
      sender.tab
    )
      .then(() => sendResponse({ ok: true }))
      .catch((err) => {
        console.error("Error executing floating popover action:", err);
        sendResponse({ ok: false, error: err.message });
      });
    return true;
  }

  if (message.type === "TRANSLATE_TEXT") {
    getTranslateSettings()
      .then((settings) => {
        const targetLang = message.targetLang || settings.targetLang;
        const useFallback = message.useFallback !== false;
        return translateText(message.text, targetLang, settings.fallbackLang, useFallback);
      })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => {
        console.error("Error translating text:", err);
        sendResponse({ ok: false, error: err.message || "Translation failed." });
      });
    return true;
  }

  if (message.type === "OPEN_OPTIONS_PAGE") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

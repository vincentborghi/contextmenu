// Quick Translate context menu registration and click handling.

export const TRANSLATE_MENU_ID = "action:quick-translate";

function createMenuItem(properties) {
  return new Promise((resolve) => {
    chrome.contextMenus.create(properties, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to create translate menu item:", properties.id, chrome.runtime.lastError.message);
      }
      resolve();
    });
  });
}

/**
 * Registers the Quick Translate context menu item, optionally inside a parent submenu.
 */
export async function registerTranslateMenuItem(parentId) {
  const props = {
    id: TRANSLATE_MENU_ID,
    title: "Quick Translate",
    contexts: ["selection"]
  };

  if (parentId) {
    props.parentId = parentId;
  }

  await createMenuItem(props);
}

/**
 * Opens the floating translation popover inside the active tab.
 * Falls back to injecting selection_popover.js on tabs opened before extension reload.
 */
async function sendOpenPopoverToTab(tabId, selectionText) {
  const payload = {
    type: "OPEN_TRANSLATE_POPOVER",
    selectionText
  };

  try {
    await chrome.tabs.sendMessage(tabId, payload);
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["src/content/selection_popover.js"]
    });
    await chrome.tabs.sendMessage(tabId, payload);
  }
}

/**
 * Handles clicks on the Quick Translate context menu item.
 * Returns true if handled, false otherwise.
 */
export async function handleTranslateMenuClick(info, tab) {
  if (String(info.menuItemId ?? "") !== TRANSLATE_MENU_ID) {
    return false;
  }

  const selectionText = String(info.selectionText ?? "").trim();
  if (!selectionText || !tab || typeof tab.id !== "number") {
    return true;
  }

  await sendOpenPopoverToTab(tab.id, selectionText);
  return true;
}

// Contextual search and autofill menu registration and click handling.

import {
  SEARCH_TYPES,
  buildSearchUrl,
  getSearches,
  renderTextTemplate
} from "../shared/storage.js";
import { executeAutofillAction } from "./autofill_engine.js";
import { registerTranslateMenuItem } from "./translate_menu.js";

export const SEARCH_ROOT_MENU_ID = "search-root";
export const SEARCH_ITEM_PREFIX = "search:";
export const OPTIONS_MENU_ID = "action:open-options";

function createMenuItem(properties) {
  return new Promise((resolve) => {
    chrome.contextMenus.create(properties, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to create context menu item:", properties.id, chrome.runtime.lastError.message);
      }
      resolve();
    });
  });
}

/**
 * Registers the "Search..." submenu and all configured search/autofill entries.
 * Optionally includes Quick Translate at the top or bottom inside "Search...".
 */
export async function registerSearchMenus(options = {}) {
  const searches = await getSearches();
  const hasActions = searches.some((item) => item.type !== SEARCH_TYPES.SEPARATOR);
  const translateInside = options.translateInside || null;

  if (!hasActions && !translateInside) {
    return;
  }

  await createMenuItem({
    id: SEARCH_ROOT_MENU_ID,
    title: "Search...",
    contexts: ["selection"]
  });

  if (translateInside === "top") {
    await registerTranslateMenuItem(SEARCH_ROOT_MENU_ID);
    if (hasActions) {
      await createMenuItem({
        id: SEARCH_ITEM_PREFIX + "translate-sep-top",
        parentId: SEARCH_ROOT_MENU_ID,
        type: "separator",
        contexts: ["selection"]
      });
    }
  }

  for (const item of searches) {
    if (item.type === SEARCH_TYPES.SEPARATOR) {
      await createMenuItem({
        id: SEARCH_ITEM_PREFIX + item.id,
        parentId: SEARCH_ROOT_MENU_ID,
        type: "separator",
        contexts: ["selection"]
      });
      continue;
    }

    await createMenuItem({
      id: SEARCH_ITEM_PREFIX + item.id,
      parentId: SEARCH_ROOT_MENU_ID,
      title: item.name,
      contexts: ["selection"]
    });
  }

  if (translateInside === "bottom") {
    if (hasActions) {
      await createMenuItem({
        id: SEARCH_ITEM_PREFIX + "translate-sep-bottom",
        parentId: SEARCH_ROOT_MENU_ID,
        type: "separator",
        contexts: ["selection"]
      });
    }
    await registerTranslateMenuItem(SEARCH_ROOT_MENU_ID);
  }

  await createMenuItem({
    id: SEARCH_ITEM_PREFIX + "options-sep",
    parentId: SEARCH_ROOT_MENU_ID,
    type: "separator",
    contexts: ["selection"]
  });
  await createMenuItem({
    id: OPTIONS_MENU_ID,
    parentId: SEARCH_ROOT_MENU_ID,
    title: "Options...",
    contexts: ["selection"]
  });
}

/**
 * Executes a configured search or autofill action by ID.
 */
export async function executeSearchById(searchId, context, tab) {
  const selectionText = String(context?.selectionText ?? "").trim();
  if (!selectionText) {
    return;
  }

  const searches = await getSearches();
  const target = searches.find((item) => item.id === searchId);

  if (!target) {
    console.warn("Search definition not found for item:", searchId);
    return;
  }

  if (target.type === SEARCH_TYPES.AUTOFILL) {
    const renderedText = renderTextTemplate(target.template, {
      selection: selectionText,
      pageUrl: context?.pageUrl ?? tab?.url ?? "",
      pageTitle: context?.pageTitle ?? tab?.title ?? ""
    });
    await executeAutofillAction(target, renderedText, tab);
    return;
  }

  const destinationUrl = buildSearchUrl(target.url, selectionText);
  const tabOptions = {
    url: destinationUrl,
    active: true
  };

  if (tab && typeof tab.index === "number") {
    tabOptions.index = tab.index + 1;
  }

  await chrome.tabs.create(tabOptions);
}

/**
 * Handles clicks on contextual search and autofill items.
 * Returns true if the click belonged to the search module, false otherwise.
 */
export async function handleSearchMenuClick(info, tab) {
  const menuItemId = String(info.menuItemId ?? "");
  if (!menuItemId.startsWith(SEARCH_ITEM_PREFIX)) {
    return false;
  }

  const searchId = menuItemId.slice(SEARCH_ITEM_PREFIX.length);
  await executeSearchById(
    searchId,
    {
      selectionText: info.selectionText,
      pageUrl: info.pageUrl,
      pageTitle: tab?.title
    },
    tab
  );
  return true;
}

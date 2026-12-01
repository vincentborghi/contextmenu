// Shared storage and validation helpers for contextual search definitions.

export const STORAGE_KEYS = Object.freeze({
  SEARCH_ENGINES: "searchEngines"
});

export const DEFAULT_SEARCHES = Object.freeze([
  {
    id: "default-google",
    name: "Google",
    url: "https://www.google.com/search?q=%s"
  },
  {
    id: "default-google-maps",
    name: "Google Maps",
    url: "https://www.google.fr/maps/place/%s"
  },
  {
    id: "default-google-drive",
    name: "Google Drive",
    url: "https://drive.google.com/drive/search?q=%s"
  },
  {
    id: "default-wikipedia",
    name: "Wikipedia",
    url: "https://fr.wikipedia.org/wiki/Special:Search?search=%s"
  },
  {
    id: "default-gemini",
    name: "Gemini",
    url: "https://gemini.google.com/app?q=%s&autosubmit=0"
  },
  {
    id: "default-gemini-explain",
    name: "Gemini - Explain",
    url: "https://gemini.google.com/app?q=Explain%20simply%3A%20%s&autosubmit=0"
  },
  {
    id: "default-gemini-translate-fr",
    name: "Gemini - Translate to FR",
    url: "https://gemini.google.com/app?q=Translate%20to%20French%3A%20%s&autosubmit=0"
  },
  {
    id: "default-chatgpt",
    name: "ChatGPT",
    url: "https://chatgpt.com/?q=%s"
  },
  {
    id: "default-claude",
    name: "Claude",
    url: "https://claude.ai/new?q=%s"
  }
]);

export function cloneDefaultSearches() {
  return DEFAULT_SEARCHES.map((item) => ({ ...item }));
}

export function createSearchId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return "search-" + crypto.randomUUID();
  }
  return "search-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

/**
 * Validates a search entry name and URL template.
 * Returns { valid: boolean, error?: string, cleaned?: { name: string, url: string } }.
 */
export function validateSearchInput(rawName, rawUrl) {
  const name = String(rawName ?? "").trim();
  const url = String(rawUrl ?? "").trim();

  if (!name) {
    return { valid: false, error: "Search name is required." };
  }

  if (!url) {
    return { valid: false, error: "Search URL is required." };
  }

  if (!url.includes("%s")) {
    return { valid: false, error: "Search URL must contain the %s placeholder." };
  }

  try {
    const sampleUrl = url.replaceAll("%s", "test");
    const parsed = new URL(sampleUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "Search URL must start with http:// or https://." };
    }
  } catch {
    return { valid: false, error: "Search URL is not a valid URL." };
  }

  return {
    valid: true,
    cleaned: { name, url }
  };
}

/**
 * Builds the final search URL by replacing every %s placeholder
 * with the URI-encoded query string.
 */
export function buildSearchUrl(urlTemplate, query) {
  const encodedQuery = encodeURIComponent(String(query ?? "").trim());
  return urlTemplate.replaceAll("%s", () => encodedQuery);
}

/**
 * Sanitizes an array of imported or stored search entries.
 */
export function sanitizeSearchList(rawList) {
  if (!Array.isArray(rawList)) {
    return null;
  }

  const seenIds = new Set();
  const result = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const validation = validateSearchInput(entry.name, entry.url);
    if (!validation.valid) {
      continue;
    }

    let id = typeof entry.id === "string" && entry.id.trim() ? entry.id.trim() : createSearchId();
    while (seenIds.has(id)) {
      id = createSearchId();
    }
    seenIds.add(id);

    result.push({
      id,
      name: validation.cleaned.name,
      url: validation.cleaned.url
    });
  }

  return result;
}

/**
 * Moves an item from fromIndex to toIndex and returns a new array.
 * Returns null if indices are out of bounds or identical.
 */
export function reorderList(list, fromIndex, toIndex) {
  if (
    !Array.isArray(list) ||
    fromIndex < 0 ||
    fromIndex >= list.length ||
    toIndex < 0 ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return null;
  }

  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Loads saved search entries from chrome.storage.sync.
 * Falls back to defaults if nothing has been stored yet.
 */
export async function getSearches() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.SEARCH_ENGINES);
  const stored = data[STORAGE_KEYS.SEARCH_ENGINES];

  if (!Array.isArray(stored)) {
    return cloneDefaultSearches();
  }

  return stored;
}

/**
 * Ensures defaults are persisted in chrome.storage.sync on first install
 * without overwriting an existing user configuration.
 */
export async function ensureDefaultSearches() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.SEARCH_ENGINES);
  if (!Array.isArray(data[STORAGE_KEYS.SEARCH_ENGINES])) {
    const defaults = cloneDefaultSearches();
    await chrome.storage.sync.set({ [STORAGE_KEYS.SEARCH_ENGINES]: defaults });
    return defaults;
  }
  return data[STORAGE_KEYS.SEARCH_ENGINES];
}

/**
 * Saves the full list of search entries to chrome.storage.sync.
 */
export async function saveSearches(searches) {
  await chrome.storage.sync.set({ [STORAGE_KEYS.SEARCH_ENGINES]: searches });
}

/**
 * Resets stored searches back to the built-in defaults.
 */
export async function resetDefaultSearches() {
  const defaults = cloneDefaultSearches();
  await saveSearches(defaults);
  return defaults;
}

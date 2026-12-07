// Shared storage, schema normalization, and validation helpers
// for URL searches and generic form-autofill contextual actions.

export const STORAGE_KEYS = Object.freeze({
  SEARCH_ENGINES: "searchEngines",
  UI_SETTINGS: "uiSettings",
  TRANSLATE_SETTINGS: "translateSettings"
});

export const DEFAULT_UI_SETTINGS = Object.freeze({
  selectionPopoverEnabled: true,
  defaultHoverItemId: "default-google",
  proposeIncognitoByDefault: false
});

export const INCOGNITO_MODES = Object.freeze({
  DEFAULT: "default",
  SHOW: "show",
  HIDE: "hide"
});

export const TRANSLATE_POSITIONS = Object.freeze({
  HIDDEN: "hidden",
  TOP: "top",
  BOTTOM: "bottom",
  INSIDE_SEARCH_TOP: "inside_search_top",
  INSIDE_SEARCH_BOTTOM: "inside_search_bottom"
});

export const DEFAULT_TRANSLATE_SETTINGS = Object.freeze({
  position: TRANSLATE_POSITIONS.TOP,
  targetLang: "fr",
  fallbackLang: "en"
});

export const TRANSLATE_LANGUAGES = Object.freeze([
  { code: "fr", label: "French" },
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "nl", label: "Dutch" },
  { code: "pl", label: "Polish" },
  { code: "ru", label: "Russian" },
  { code: "ja", label: "Japanese" },
  { code: "zh-CN", label: "Chinese (Simplified)" }
]);

export const SEARCH_TYPES = Object.freeze({
  URL: "url",
  AUTOFILL: "autofill",
  SEPARATOR: "separator"
});

export const SUBMIT_MODES = Object.freeze({
  NONE: "none",
  ENTER: "enter",
  CLICK: "click"
});

const GEMINI_EDITOR_SELECTOR =
  'rich-textarea .ql-editor[contenteditable="true"], div.ql-editor[contenteditable="true"], [contenteditable="true"][role="textbox"]';
const GEMINI_SEND_SELECTOR =
  'button.send-button, button[aria-label*="Send" i], button[aria-label*="Envoyer" i]';

export const DEFAULT_SEARCHES = Object.freeze([
  {
    id: "default-google",
    type: SEARCH_TYPES.URL,
    name: "Google",
    url: "https://www.google.com/search?q=%s"
  },
  {
    id: "default-google-maps",
    type: SEARCH_TYPES.URL,
    name: "Google Maps",
    url: "https://www.google.fr/maps/place/%s"
  },
  {
    id: "default-google-drive",
    type: SEARCH_TYPES.URL,
    name: "Google Drive",
    url: "https://drive.google.com/drive/search?q=%s"
  },
  {
    id: "default-wikipedia",
    type: SEARCH_TYPES.URL,
    name: "Wikipedia",
    url: "https://fr.wikipedia.org/wiki/Special:Search?search=%s"
  },
  {
    id: "default-sep-ai",
    type: SEARCH_TYPES.SEPARATOR
  },
  {
    id: "default-gemini",
    type: SEARCH_TYPES.AUTOFILL,
    name: "Gemini",
    url: "https://gemini.google.com/app",
    selector: GEMINI_EDITOR_SELECTOR,
    template: "%s",
    submit: SUBMIT_MODES.NONE,
    submitSelector: GEMINI_SEND_SELECTOR
  },
  {
    id: "default-gemini-explain",
    type: SEARCH_TYPES.AUTOFILL,
    name: "Gemini - Explain",
    url: "https://gemini.google.com/app",
    selector: GEMINI_EDITOR_SELECTOR,
    template: "Explain simply: %s",
    submit: SUBMIT_MODES.NONE,
    submitSelector: GEMINI_SEND_SELECTOR
  },
  {
    id: "default-gemini-translate-fr",
    type: SEARCH_TYPES.AUTOFILL,
    name: "Gemini - Translate to FR",
    url: "https://gemini.google.com/app",
    selector: GEMINI_EDITOR_SELECTOR,
    template: "Translate to French: %s",
    submit: SUBMIT_MODES.NONE,
    submitSelector: GEMINI_SEND_SELECTOR
  },
  {
    id: "default-chatgpt",
    type: SEARCH_TYPES.URL,
    name: "ChatGPT",
    url: "https://chatgpt.com/?q=%s"
  },
  {
    id: "default-claude",
    type: SEARCH_TYPES.URL,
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
 * Normalizes a stored entry so legacy entries without a type field
 * default cleanly to type="url".
 */
export function normalizeSearchEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return null;
  }

  const id = typeof entry.id === "string" && entry.id.trim() ? entry.id.trim() : createSearchId();

  if (entry.type === SEARCH_TYPES.SEPARATOR) {
    return {
      id,
      type: SEARCH_TYPES.SEPARATOR
    };
  }

  const type = entry.type === SEARCH_TYPES.AUTOFILL ? SEARCH_TYPES.AUTOFILL : SEARCH_TYPES.URL;
  const incognitoOption = Object.values(INCOGNITO_MODES).includes(entry.incognitoOption)
    ? entry.incognitoOption
    : INCOGNITO_MODES.DEFAULT;

  const base = {
    id,
    type,
    name: String(entry.name ?? "").trim(),
    url: String(entry.url ?? "").trim(),
    incognitoOption
  };

  if (type === SEARCH_TYPES.AUTOFILL) {
    const submit = Object.values(SUBMIT_MODES).includes(entry.submit)
      ? entry.submit
      : SUBMIT_MODES.NONE;

    return {
      ...base,
      selector: String(entry.selector ?? "").trim(),
      template: String(entry.template ?? "%s").trim(),
      submit,
      submitSelector: String(entry.submitSelector ?? "").trim()
    };
  }

  return base;
}

/**
 * Validates either a legacy (rawName, rawUrl) pair or a full entry object
 * supporting both type="url" and type="autofill".
 * Returns { valid: boolean, error?: string, cleaned?: object }.
 */
export function validateSearchInput(inputOrName, rawUrl) {
  const input =
    typeof inputOrName === "object" && inputOrName !== null
      ? inputOrName
      : { type: SEARCH_TYPES.URL, name: inputOrName, url: rawUrl };

  if (input.type === SEARCH_TYPES.SEPARATOR) {
    return {
      valid: true,
      cleaned: {
        type: SEARCH_TYPES.SEPARATOR
      }
    };
  }

  const type = input.type === SEARCH_TYPES.AUTOFILL ? SEARCH_TYPES.AUTOFILL : SEARCH_TYPES.URL;
  const name = String(input.name ?? "").trim();
  const url = String(input.url ?? "").trim();
  const incognitoOption = Object.values(INCOGNITO_MODES).includes(input.incognitoOption)
    ? input.incognitoOption
    : INCOGNITO_MODES.DEFAULT;

  if (!name) {
    return { valid: false, error: "Search name is required." };
  }

  if (!url) {
    return { valid: false, error: "URL is required." };
  }

  if (type === SEARCH_TYPES.URL && !url.includes("%s")) {
    return { valid: false, error: "Search URL must contain the %s placeholder." };
  }

  try {
    const sampleUrl = url.replaceAll("%s", "test");
    const parsed = new URL(sampleUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "URL must start with http:// or https://." };
    }
  } catch {
    return { valid: false, error: "URL is not a valid web address." };
  }

  if (type === SEARCH_TYPES.AUTOFILL) {
    const selector = String(input.selector ?? "").trim();
    const template = String(input.template ?? "").trim();
    const submit = Object.values(SUBMIT_MODES).includes(input.submit)
      ? input.submit
      : SUBMIT_MODES.NONE;
    const submitSelector = String(input.submitSelector ?? "").trim();

    if (!selector) {
      return { valid: false, error: "CSS selector is required for form autofill." };
    }

    if (!template) {
      return { valid: false, error: "Text template is required for form autofill." };
    }

    if (submit === SUBMIT_MODES.CLICK && !submitSelector) {
      return { valid: false, error: "Submit button CSS selector is required for click submit mode." };
    }

    return {
      valid: true,
      cleaned: {
        type,
        name,
        url,
        incognitoOption,
        selector,
        template,
        submit,
        submitSelector
      }
    };
  }

  return {
    valid: true,
    cleaned: {
      type,
      name,
      url,
      incognitoOption
    }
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
 * Renders a plain-text autofill template using placeholders:
 * %s (selected text), %url (source page URL), %title (source page title).
 */
export function renderTextTemplate(template, context) {
  const selection = String(context?.selection ?? "").trim();
  const pageUrl = String(context?.pageUrl ?? "").trim();
  const pageTitle = String(context?.pageTitle ?? "").trim();

  return String(template ?? "%s")
    .replaceAll("%s", () => selection)
    .replaceAll("%url", () => pageUrl)
    .replaceAll("%title", () => pageTitle);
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

    const validation = validateSearchInput(entry);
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
      ...validation.cleaned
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

  return stored.map(normalizeSearchEntry).filter(Boolean);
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
  return data[STORAGE_KEYS.SEARCH_ENGINES].map(normalizeSearchEntry).filter(Boolean);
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

/**
 * Loads UI settings from chrome.storage.sync with defaults applied.
 */
export async function getUiSettings() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.UI_SETTINGS);
  const stored = data[STORAGE_KEYS.UI_SETTINGS];
  if (!stored || typeof stored !== "object") {
    return { ...DEFAULT_UI_SETTINGS };
  }
  return {
    ...DEFAULT_UI_SETTINGS,
    selectionPopoverEnabled: stored.selectionPopoverEnabled !== false,
    defaultHoverItemId:
      typeof stored.defaultHoverItemId === "string"
        ? stored.defaultHoverItemId
        : DEFAULT_UI_SETTINGS.defaultHoverItemId,
    proposeIncognitoByDefault: stored.proposeIncognitoByDefault === true
  };
}

/**
 * Saves UI settings to chrome.storage.sync.
 */
export async function saveUiSettings(settings) {
  const current = await getUiSettings();
  const merged = {
    ...current,
    selectionPopoverEnabled:
      typeof settings?.selectionPopoverEnabled === "boolean"
        ? settings.selectionPopoverEnabled
        : current.selectionPopoverEnabled,
    defaultHoverItemId:
      typeof settings?.defaultHoverItemId === "string"
        ? settings.defaultHoverItemId
        : current.defaultHoverItemId,
    proposeIncognitoByDefault:
      typeof settings?.proposeIncognitoByDefault === "boolean"
        ? settings.proposeIncognitoByDefault
        : current.proposeIncognitoByDefault
  };
  await chrome.storage.sync.set({ [STORAGE_KEYS.UI_SETTINGS]: merged });
  return merged;
}

/**
 * Normalizes translate settings with safe defaults.
 */
export function normalizeTranslateSettings(stored) {
  if (!stored || typeof stored !== "object") {
    return { ...DEFAULT_TRANSLATE_SETTINGS };
  }

  const validPositions = Object.values(TRANSLATE_POSITIONS);
  const position = validPositions.includes(stored.position)
    ? stored.position
    : DEFAULT_TRANSLATE_SETTINGS.position;

  const targetLang =
    typeof stored.targetLang === "string" && stored.targetLang.trim()
      ? stored.targetLang.trim()
      : DEFAULT_TRANSLATE_SETTINGS.targetLang;

  const fallbackLang =
    typeof stored.fallbackLang === "string"
      ? stored.fallbackLang.trim()
      : DEFAULT_TRANSLATE_SETTINGS.fallbackLang;

  return {
    position,
    targetLang,
    fallbackLang
  };
}

/**
 * Loads Quick Translate settings from chrome.storage.sync.
 */
export async function getTranslateSettings() {
  const data = await chrome.storage.sync.get(STORAGE_KEYS.TRANSLATE_SETTINGS);
  return normalizeTranslateSettings(data[STORAGE_KEYS.TRANSLATE_SETTINGS]);
}

/**
 * Saves Quick Translate settings to chrome.storage.sync.
 */
export async function saveTranslateSettings(settings) {
  const normalized = normalizeTranslateSettings(settings);
  await chrome.storage.sync.set({ [STORAGE_KEYS.TRANSLATE_SETTINGS]: normalized });
  return normalized;
}

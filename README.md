# Custom Context Menu (Chrome Extension)

A Manifest V3 Chrome extension that adds a customizable right-click context menu supporting both **URL searches** and **generic form autofill** on any website.

## Features

- **Contextual Menu (`Search...`)**: Select text on any web page, right-click, and trigger a URL search or a generic form autofill in a new active tab next to the current tab.
- **Floating Selection Quick-Menu**: Selecting text displays a small green mouse icon right next to the cursor; hovering or clicking it opens the compact action menu immediately under the cursor (toggleable in Options).
- **Quick Translate (Inline Popover)**: Instant inline translation in a Shadow DOM popover using keyless Google Translate (with auto language detection, auto-switch fallback language, live language selector, Copy button, and configurable menu position or hidden mode in Options).
- **Two Action Modes**:
  - **URL Search (`type: "url"`)**: Replaces `%s` in any `http://` or `https://` URL with the URI-encoded selection.
  - **Form Autofill (`type: "autofill"`)**: Opens any target URL, waits for the matching CSS selector (including `<input>`, `<textarea>`, `contenteditable`, and open Shadow DOM), fills a text template (`%s`, `%url`, `%title`), and optionally submits (`none`, `enter`, or `click` on a button selector).
- **Predefined Actions**:
  - `Google` — `https://www.google.com/search?q=%s`
  - `Google Maps` — `https://www.google.fr/maps/place/%s`
  - `Google Drive` — `https://drive.google.com/drive/search?q=%s`
  - `Wikipedia` — `https://fr.wikipedia.org/wiki/Special:Search?search=%s`
  - `Gemini` (Autofill) — `https://gemini.google.com/app` (`%s`, prefill only)
  - `Gemini - Explain` (Autofill) — `https://gemini.google.com/app` (`Explain simply: %s`, prefill only)
  - `Gemini - Translate to FR` (Autofill) — `https://gemini.google.com/app` (`Translate to French: %s`, prefill only)
  - `ChatGPT` — `https://chatgpt.com/?q=%s`
  - `Claude` — `https://claude.ai/new?q=%s`
- **Sync Storage**: Configuration is stored in `chrome.storage.sync`.
- **Popup & Full Options Page**: Quick view/reorder/add/remove from the toolbar popup, or open Options to configure URL & Form Autofill rules, edit inline, drag-and-drop reorder, reset defaults, and import/export JSON.

## Installation (Unpacked)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this repository folder.
4. Highlight any text on a webpage, right-click, and use **Search...**.

## Project Structure

- `manifest.json` — Chrome Extension Manifest V3 definition (`contextMenus`, `storage`, `scripting`, `host_permissions: ["<all_urls>"]`).
- `icons/` — Extension icons (16, 32, 48, 128 px).
- `src/shared/storage.js` — Shared `chrome.storage.sync` persistence, schema normalization, template rendering, and validation.
- `src/background/autofill_engine.js` — Generic `chrome.scripting.executeScript` autofill engine.
- `src/background/search_menu.js` — Contextual menu registration and click dispatcher.
- `src/background/service_worker.js` — Service worker coordinating context menu modules.
- `src/popup/` — Quick popup UI from the extension icon.
- `src/options/` — Full settings UI (URL & Form Autofill editor, reorder, JSON import/export, reset).

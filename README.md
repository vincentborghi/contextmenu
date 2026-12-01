# Custom Context Menu (Chrome Extension)

A Manifest V3 Chrome extension that adds a customizable right-click context menu.

## Current Features

- **Contextual Search (`Search...`)**: Select text on any web page, right-click, and open a search in a new active tab next to the current tab.
- **Predefined Searches**:
  - `Google` — `https://www.google.com/search?q=%s`
  - `Google Maps` — `https://www.google.fr/maps/place/%s`
  - `Google Drive` — `https://drive.google.com/drive/search?q=%s`
  - `Wikipedia` — `https://fr.wikipedia.org/wiki/Special:Search?search=%s`
  - `Gemini` — `https://gemini.google.com/app?q=%s&autosubmit=0`
  - `Gemini - Explain` — `https://gemini.google.com/app?q=Explain%20simply%3A%20%s&autosubmit=0`
  - `Gemini - Translate to FR` — `https://gemini.google.com/app?q=Translate%20to%20French%3A%20%s&autosubmit=0`
  - `ChatGPT` — `https://chatgpt.com/?q=%s`
  - `Claude` — `https://claude.ai/new?q=%s`
- **Gemini URL Prompt Support**: Includes a lightweight content script on `https://gemini.google.com/*` that reads `?q=` (or `?prompt=`), fills the prompt editor, and submits automatically (append `&autosubmit=0` to prefill without submitting).
- **Custom Searches**: Define any search URL using `%s` as the placeholder for the selected text.
- **Sync Storage**: Configuration is stored in `chrome.storage.sync`.
- **Popup & Full Options Page**: Quick-add/remove from the toolbar popup, or open Options to edit, reorder, reset defaults, and import/export JSON.

## Installation (Unpacked)

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this repository folder.
4. Highlight any text on a webpage, right-click, and use **Search...**.

## Project Structure

- `manifest.json` — Chrome Extension Manifest V3 definition.
- `icons/` — Extension icons (16, 32, 48, 128 px).
- `src/shared/storage.js` — Shared `chrome.storage.sync` persistence, defaults, and validation.
- `src/background/search_menu.js` — Contextual search menu registration and click handler.
- `src/background/service_worker.js` — Service worker coordinating context menu modules (ready for future non-search features).
- `src/popup/` — Quick popup UI from the extension icon.
- `src/options/` — Full settings UI (edit, reorder, JSON import/export, reset).

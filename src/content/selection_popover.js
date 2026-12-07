// Floating selection quick-menu and instant translation popover rendered inside
// an isolated Shadow DOM.

(function initSelectionPopover() {
  if (window.__ccmSelectionPopoverLoaded) {
    return;
  }
  window.__ccmSelectionPopoverLoaded = true;

  const STORAGE_KEY_SEARCHES = "searchEngines";
  const STORAGE_KEY_UI = "uiSettings";
  const STORAGE_KEY_TRANSLATE = "translateSettings";
  const HOST_ID = "ccm-selection-popover-host";
  const TRANSLATE_ITEM_ID = "action:quick-translate";
  const DEFAULT_HOVER_ITEM_ID = "default-google";
  const MENU_CLICK_GUARD_MS = 140;

  const TRANSLATE_LANGUAGES = [
    ["fr", "French"],
    ["en", "English"],
    ["es", "Spanish"],
    ["de", "German"],
    ["it", "Italian"],
    ["pt", "Portuguese"],
    ["nl", "Dutch"],
    ["pl", "Polish"],
    ["ru", "Russian"],
    ["ja", "Japanese"],
    ["zh-CN", "Chinese (Simplified)"]
  ];

  let enabled = true;
  let defaultHoverItemId = DEFAULT_HOVER_ITEM_ID;
  let proposeIncognitoByDefault = false;
  let actions = [];
  let translateSettings = {
    position: "top",
    targetLang: "fr",
    fallbackLang: "en"
  };

  let currentSelectionText = "";
  let hostEl = null;
  let pillWrapperEl = null;
  let pillBtn = null;
  let menuEl = null;
  let translateCardEl = null;
  let translateSourceEl = null;
  let translateLangSelectEl = null;
  let translateBodyEl = null;
  let translateCopyBtn = null;

  let isMenuOpen = false;
  let menuOpenedAt = 0;
  let isTranslateOpen = false;
  let hideMenuTimer = null;
  let anchorX = 0;
  let anchorY = 0;
  let lastTranslatedText = "";
  let lastSourceText = "";
  let translateRequestSeq = 0;

  function normalizeTranslate(raw) {
    if (!raw || typeof raw !== "object") {
      return { position: "top", targetLang: "fr", fallbackLang: "en" };
    }
    return {
      position: typeof raw.position === "string" ? raw.position : "top",
      targetLang: typeof raw.targetLang === "string" && raw.targetLang ? raw.targetLang : "fr",
      fallbackLang: typeof raw.fallbackLang === "string" ? raw.fallbackLang : "en"
    };
  }

  function loadInitialState() {
    chrome.storage.sync.get([STORAGE_KEY_SEARCHES, STORAGE_KEY_UI, STORAGE_KEY_TRANSLATE], (data) => {
      if (chrome.runtime.lastError) {
        return;
      }
      if (Array.isArray(data[STORAGE_KEY_SEARCHES])) {
        actions = data[STORAGE_KEY_SEARCHES];
      }
      if (data[STORAGE_KEY_UI] && typeof data[STORAGE_KEY_UI] === "object") {
        enabled = data[STORAGE_KEY_UI].selectionPopoverEnabled !== false;
        if (typeof data[STORAGE_KEY_UI].defaultHoverItemId === "string") {
          defaultHoverItemId = data[STORAGE_KEY_UI].defaultHoverItemId;
        }
        proposeIncognitoByDefault = data[STORAGE_KEY_UI].proposeIncognitoByDefault === true;
      }
      if (data[STORAGE_KEY_TRANSLATE]) {
        translateSettings = normalizeTranslate(data[STORAGE_KEY_TRANSLATE]);
      }
      if (!enabled) {
        hidePillAndMenu();
      }
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync") {
      return;
    }
    if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY_SEARCHES)) {
      const next = changes[STORAGE_KEY_SEARCHES].newValue;
      actions = Array.isArray(next) ? next : [];
      if (isMenuOpen) {
        renderMenuItems();
      }
    }
    if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY_UI)) {
      const nextUi = changes[STORAGE_KEY_UI].newValue;
      enabled = !nextUi || nextUi.selectionPopoverEnabled !== false;
      defaultHoverItemId =
        nextUi && typeof nextUi.defaultHoverItemId === "string"
          ? nextUi.defaultHoverItemId
          : DEFAULT_HOVER_ITEM_ID;
      proposeIncognitoByDefault = Boolean(nextUi && nextUi.proposeIncognitoByDefault === true);
      if (!enabled) {
        hidePillAndMenu();
      } else if (isMenuOpen) {
        renderMenuItems();
      }
    }
    if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY_TRANSLATE)) {
      translateSettings = normalizeTranslate(changes[STORAGE_KEY_TRANSLATE].newValue);
      if (isMenuOpen) {
        renderMenuItems();
      }
    }
  });

  function isTranslateVisible() {
    return translateSettings.position !== "hidden";
  }

  function isTranslateAtTop() {
    return (
      translateSettings.position === "top" ||
      translateSettings.position === "inside_search_top"
    );
  }

  function isTranslateAtBottom() {
    return (
      translateSettings.position === "bottom" ||
      translateSettings.position === "inside_search_bottom"
    );
  }

  function hasRunnableActions() {
    return (
      isTranslateVisible() ||
      actions.some((item) => item && item.type !== "separator")
    );
  }

  function ensureDom() {
    if (hostEl && document.documentElement.contains(hostEl)) {
      return;
    }

    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.style.position = "fixed";
    hostEl.style.top = "0";
    hostEl.style.left = "0";
    hostEl.style.zIndex = "2147483647";
    hostEl.style.pointerEvents = "none";

    const shadow = hostEl.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
      }
      .wrapper {
        position: fixed;
        display: none;
        pointer-events: auto;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        color: #0f172a;
      }
      .wrapper.visible {
        display: block;
      }
      .pill {
        position: relative;
        z-index: 1;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid rgba(15, 23, 42, 0.14);
        border-radius: 8px;
        background: #ffffff;
        box-shadow: 0 3px 10px rgba(15, 23, 42, 0.18);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.12s ease, box-shadow 0.12s ease;
      }
      .pill:hover {
        transform: scale(1.06);
        box-shadow: 0 5px 14px rgba(15, 23, 42, 0.24);
      }
      .menu {
        position: fixed;
        z-index: 2;
        min-width: 195px;
        max-width: 285px;
        max-height: 360px;
        overflow-y: auto;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 9px;
        box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
        padding: 5px;
        display: none;
        flex-direction: column;
        gap: 2px;
      }
      .menu.open {
        display: flex;
      }
      .menu-header {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #64748b;
        padding: 4px 8px 3px;
        user-select: none;
      }
      .menu-item {
        width: 100%;
        border: none;
        background: transparent;
        color: #0f172a;
        font-family: inherit;
        font-size: 13px;
        text-align: left;
        padding: 6px 9px;
        border-radius: 6px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .menu-item:hover {
        background: #eff6ff;
        color: #1d4ed8;
      }
      .menu-item-default {
        font-weight: 600;
      }
      .menu-row {
        display: flex;
        align-items: center;
        gap: 2px;
        width: 100%;
      }
      .menu-row .menu-item {
        flex: 1;
        min-width: 0;
      }
      .menu-incognito-btn {
        width: 26px;
        height: 26px;
        padding: 0;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: #64748b;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        opacity: 0.6;
        transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
      }
      .menu-row:hover .menu-incognito-btn {
        opacity: 1;
      }
      .menu-incognito-btn:hover {
        background: #1e293b;
        color: #ffffff;
        opacity: 1;
      }
      .menu-item-label {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .menu-item-tag {
        font-size: 10px;
        font-weight: 600;
        padding: 1px 5px;
        border-radius: 999px;
        background: #dcfce7;
        color: #15803d;
        flex-shrink: 0;
      }
      .menu-item-tag-translate {
        background: #e0f2fe;
        color: #0369a1;
      }
      .menu-separator {
        border: none;
        border-top: 1px solid #e2e8f0;
        margin: 4px 6px;
      }
      .menu-item-options {
        color: #475569;
        font-size: 12px;
      }
      .translate-card {
        position: fixed;
        display: none;
        flex-direction: column;
        width: 360px;
        max-width: calc(100vw - 24px);
        max-height: 360px;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        box-shadow: 0 14px 36px rgba(15, 23, 42, 0.24);
        pointer-events: auto;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        color: #0f172a;
        overflow: hidden;
      }
      .translate-card.open {
        display: flex;
      }
      .translate-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
      }
      .translate-langs {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .lang-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 6px;
        border-radius: 5px;
        background: #e0f2fe;
        color: #0369a1;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
      }
      .lang-arrow {
        color: #64748b;
        font-size: 12px;
      }
      .lang-select {
        border: 1px solid #cbd5e1;
        border-radius: 5px;
        background: #ffffff;
        color: #0f172a;
        font-family: inherit;
        font-size: 12px;
        padding: 2px 6px;
        cursor: pointer;
      }
      .translate-actions {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }
      .t-btn {
        border: 1px solid #cbd5e1;
        border-radius: 5px;
        background: #ffffff;
        color: #334155;
        font-family: inherit;
        font-size: 11px;
        font-weight: 600;
        padding: 3px 8px;
        cursor: pointer;
      }
      .t-btn:hover {
        background: #f1f5f9;
        color: #0f172a;
      }
      .t-btn-close {
        padding: 3px 7px;
      }
      .translate-body {
        padding: 12px 14px;
        overflow-y: auto;
        white-space: pre-wrap;
        word-break: break-word;
        line-height: 1.5;
        font-size: 13.5px;
        color: #0f172a;
        user-select: text;
      }
      .translate-body.loading {
        color: #64748b;
        font-style: italic;
      }
      .translate-body.error {
        color: #dc2626;
      }
    `;

    pillWrapperEl = document.createElement("div");
    pillWrapperEl.className = "wrapper";

    pillBtn = document.createElement("button");
    pillBtn.type = "button";
    pillBtn.className = "pill";
    pillBtn.title = "Custom Context Menu";
    pillBtn.setAttribute("aria-label", "Open Custom Context Menu");

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");

    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", "4");
    rect.setAttribute("y", "1.5");
    rect.setAttribute("width", "16");
    rect.setAttribute("height", "21");
    rect.setAttribute("rx", "7");
    rect.setAttribute("fill", "#16a34a");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M12.8 3.2 H13.5 A4.8 4.8 0 0 1 18.3 8 V10.8 H12.8 Z");
    path.setAttribute("fill", "#ffffff");

    svg.appendChild(rect);
    svg.appendChild(path);
    pillBtn.appendChild(svg);

    menuEl = document.createElement("div");
    menuEl.className = "menu";
    menuEl.setAttribute("role", "menu");

    // Prevent mousedown inside the quick-menu from clearing page selection.
    pillWrapperEl.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    pillBtn.addEventListener("mouseenter", (event) => {
      cancelHideMenuTimer();
      openMenu(event);
    });

    pillBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      cancelHideMenuTimer();
      openMenu(event);
    });

    pillBtn.addEventListener("mouseleave", () => {
      scheduleHideMenu();
    });

    menuEl.addEventListener("mouseenter", () => {
      cancelHideMenuTimer();
    });

    menuEl.addEventListener("mouseleave", () => {
      scheduleHideMenu();
    });

    pillWrapperEl.appendChild(pillBtn);
    pillWrapperEl.appendChild(menuEl);

    // Build instant translation popover card.
    translateCardEl = document.createElement("div");
    translateCardEl.className = "translate-card";
    translateCardEl.setAttribute("role", "dialog");
    translateCardEl.setAttribute("aria-label", "Quick Translate");

    const tHeader = document.createElement("div");
    tHeader.className = "translate-header";

    const tLangs = document.createElement("div");
    tLangs.className = "translate-langs";

    translateSourceEl = document.createElement("span");
    translateSourceEl.className = "lang-badge";
    translateSourceEl.textContent = "AUTO";

    const arrow = document.createElement("span");
    arrow.className = "lang-arrow";
    arrow.textContent = "->";

    translateLangSelectEl = document.createElement("select");
    translateLangSelectEl.className = "lang-select";
    translateLangSelectEl.setAttribute("aria-label", "Target language");
    for (const [code, label] of TRANSLATE_LANGUAGES) {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = label;
      translateLangSelectEl.appendChild(opt);
    }

    translateLangSelectEl.addEventListener("change", () => {
      if (lastSourceText) {
        requestTranslation(lastSourceText, translateLangSelectEl.value, false);
      }
    });

    tLangs.appendChild(translateSourceEl);
    tLangs.appendChild(arrow);
    tLangs.appendChild(translateLangSelectEl);

    const tActions = document.createElement("div");
    tActions.className = "translate-actions";

    translateCopyBtn = document.createElement("button");
    translateCopyBtn.type = "button";
    translateCopyBtn.className = "t-btn";
    translateCopyBtn.textContent = "Copy";
    translateCopyBtn.addEventListener("click", () => {
      if (!lastTranslatedText) {
        return;
      }
      navigator.clipboard
        .writeText(lastTranslatedText)
        .then(() => {
          translateCopyBtn.textContent = "Copied";
          setTimeout(() => {
            translateCopyBtn.textContent = "Copy";
          }, 1400);
        })
        .catch(() => {
          translateCopyBtn.textContent = "Failed";
          setTimeout(() => {
            translateCopyBtn.textContent = "Copy";
          }, 1400);
        });
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "t-btn t-btn-close";
    closeBtn.textContent = "x";
    closeBtn.title = "Close";
    closeBtn.addEventListener("click", () => hideTranslateCard());

    tActions.appendChild(translateCopyBtn);
    tActions.appendChild(closeBtn);

    tHeader.appendChild(tLangs);
    tHeader.appendChild(tActions);

    translateBodyEl = document.createElement("div");
    translateBodyEl.className = "translate-body";

    translateCardEl.appendChild(tHeader);
    translateCardEl.appendChild(translateBodyEl);

    shadow.appendChild(style);
    shadow.appendChild(pillWrapperEl);
    shadow.appendChild(translateCardEl);

    document.documentElement.appendChild(hostEl);
  }

  function cancelHideMenuTimer() {
    if (hideMenuTimer) {
      clearTimeout(hideMenuTimer);
      hideMenuTimer = null;
    }
  }

  function scheduleHideMenu() {
    cancelHideMenuTimer();
    hideMenuTimer = setTimeout(() => {
      closeMenu();
    }, 200);
  }

  function createTranslateMenuButton() {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "menu-item";
    btn.setAttribute("role", "menuitem");
    btn.dataset.itemId = TRANSLATE_ITEM_ID;

    const label = document.createElement("span");
    label.className = "menu-item-label";
    label.textContent = "Quick Translate";
    btn.appendChild(label);

    const tag = document.createElement("span");
    tag.className = "menu-item-tag menu-item-tag-translate";
    tag.textContent = "Inline";
    btn.appendChild(tag);

    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Date.now() - menuOpenedAt < MENU_CLICK_GUARD_MS) {
        return;
      }
      const text = currentSelectionText;
      const point = { x: anchorX, y: anchorY };
      hidePillAndMenu();
      openTranslatePopover(text, point);
    });

    return btn;
  }

  function shouldProposeIncognito(item) {
    if (!item || item.type === "separator") {
      return false;
    }
    if (item.incognitoOption === "show") {
      return true;
    }
    if (item.incognitoOption === "hide") {
      return false;
    }
    return proposeIncognitoByDefault;
  }

  function createIncognitoMaskSvg() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", "15");
    svg.setAttribute("height", "15");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    // Stylized incognito mask (domino mask with two eye cutouts)
    const maskPath = document.createElementNS(svgNS, "path");
    maskPath.setAttribute(
      "d",
      "M2.5 11.5 C2.5 8.5 5 7 8.5 7 C10.4 7 11.3 8 12 8 C12.7 8 13.6 7 15.5 7 C19 7 21.5 8.5 21.5 11.5 C21.5 14.8 18.8 17 15.8 17 C13.8 17 12.8 15.6 12 15.6 C11.2 15.6 10.2 17 8.2 17 C5.2 17 2.5 14.8 2.5 11.5 Z"
    );
    maskPath.setAttribute("fill", "currentColor");
    maskPath.setAttribute("stroke", "none");

    const leftEye = document.createElementNS(svgNS, "ellipse");
    leftEye.setAttribute("cx", "8.3");
    leftEye.setAttribute("cy", "11.9");
    leftEye.setAttribute("rx", "2.1");
    leftEye.setAttribute("ry", "1.35");
    leftEye.setAttribute("fill", "#ffffff");
    leftEye.setAttribute("stroke", "none");

    const rightEye = document.createElementNS(svgNS, "ellipse");
    rightEye.setAttribute("cx", "15.7");
    rightEye.setAttribute("cy", "11.9");
    rightEye.setAttribute("rx", "2.1");
    rightEye.setAttribute("ry", "1.35");
    rightEye.setAttribute("fill", "#ffffff");
    rightEye.setAttribute("stroke", "none");

    svg.appendChild(maskPath);
    svg.appendChild(leftEye);
    svg.appendChild(rightEye);
    return svg;
  }

  function triggerSearchAction(item, incognito) {
    const selectionCopy = currentSelectionText;
    hidePillAndMenu();

    chrome.runtime.sendMessage({
      type: "EXECUTE_SEARCH_ACTION",
      searchId: item.id,
      selectionText: selectionCopy,
      pageUrl: window.location.href,
      pageTitle: document.title,
      incognito: Boolean(incognito)
    });
  }

  function appendSeparator() {
    const hr = document.createElement("hr");
    hr.className = "menu-separator";
    hr.setAttribute("role", "separator");
    menuEl.appendChild(hr);
  }

  function renderMenuItems() {
    menuEl.textContent = "";

    const hasSearchActions = actions.some((item) => item && item.type !== "separator");

    if (isTranslateAtTop()) {
      menuEl.appendChild(createTranslateMenuButton());
      if (hasSearchActions) {
        appendSeparator();
      }
    }

    if (hasSearchActions) {
      const header = document.createElement("div");
      header.className = "menu-header";
      header.textContent = "Search...";
      menuEl.appendChild(header);

      for (const item of actions) {
        if (item.type === "separator") {
          appendSeparator();
          continue;
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "menu-item";
        btn.setAttribute("role", "menuitem");
        btn.dataset.itemId = item.id;

        const label = document.createElement("span");
        label.className = "menu-item-label";
        label.textContent = item.name;
        btn.appendChild(label);

        if (item.type === "autofill") {
          const tag = document.createElement("span");
          tag.className = "menu-item-tag";
          tag.textContent = "Fill";
          btn.appendChild(tag);
        }

        btn.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (Date.now() - menuOpenedAt < MENU_CLICK_GUARD_MS) {
            return;
          }
          triggerSearchAction(item, event.shiftKey);
        });

        if (shouldProposeIncognito(item)) {
          const row = document.createElement("div");
          row.className = "menu-row";

          const incogBtn = document.createElement("button");
          incogBtn.type = "button";
          incogBtn.className = "menu-incognito-btn";
          incogBtn.title = "Open " + item.name + " in Incognito window (or Shift+Click)";
          incogBtn.setAttribute("aria-label", "Open " + item.name + " in Incognito window");
          incogBtn.appendChild(createIncognitoMaskSvg());

          incogBtn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (Date.now() - menuOpenedAt < MENU_CLICK_GUARD_MS) {
              return;
            }
            triggerSearchAction(item, true);
          });

          row.appendChild(btn);
          row.appendChild(incogBtn);
          menuEl.appendChild(row);
        } else {
          menuEl.appendChild(btn);
        }
      }
    }

    if (isTranslateAtBottom()) {
      if (hasSearchActions) {
        appendSeparator();
      }
      menuEl.appendChild(createTranslateMenuButton());
    }

    appendSeparator();
    const optionsBtn = document.createElement("button");
    optionsBtn.type = "button";
    optionsBtn.className = "menu-item menu-item-options";
    optionsBtn.setAttribute("role", "menuitem");
    optionsBtn.textContent = "Options...";
    optionsBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      hidePillAndMenu();
      chrome.runtime.sendMessage({ type: "OPEN_OPTIONS_PAGE" });
    });
    menuEl.appendChild(optionsBtn);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  function showPillAt(clientX, clientY) {
    if (!enabled || !hasRunnableActions()) {
      return;
    }

    ensureDom();
    closeMenu();

    const margin = 8;
    const pillSize = 28;
    const x = clamp(clientX + 10, margin, window.innerWidth - pillSize - margin);
    const y = clamp(clientY + 10, margin, window.innerHeight - pillSize - margin);

    anchorX = x;
    anchorY = y;

    pillWrapperEl.style.left = x + "px";
    pillWrapperEl.style.top = y + "px";
    pillWrapperEl.classList.add("visible");
  }

  function findTargetHoverButton() {
    if (!defaultHoverItemId) {
      return null;
    }

    const candidates = Array.from(menuEl.querySelectorAll("button[data-item-id]"));
    if (candidates.length === 0) {
      return null;
    }

    const exact = candidates.find((el) => el.dataset.itemId === defaultHoverItemId);
    if (exact) {
      return exact;
    }

    const fallbackGoogle = candidates.find((el) => el.dataset.itemId === DEFAULT_HOVER_ITEM_ID);
    return fallbackGoogle || candidates[0];
  }

  function openMenu(pointerEvent) {
    if (!hostEl || !hasRunnableActions()) {
      return;
    }

    renderMenuItems();

    const margin = 10;
    const maxAllowedHeight = Math.max(120, Math.min(360, window.innerHeight - 2 * margin));
    menuEl.style.maxHeight = maxAllowedHeight + "px";

    const targetBtn = findTargetHoverButton();
    if (targetBtn) {
      targetBtn.classList.add("menu-item-default");
    }

    menuEl.classList.add("open");
    menuEl.scrollTop = 0;
    isMenuOpen = true;
    menuOpenedAt = Date.now();

    const menuRect = menuEl.getBoundingClientRect();
    let left;
    let top;

    if (targetBtn) {
      // If the menu overflows vertically and scrolls, bring the target item into view first.
      if (menuEl.scrollHeight > menuEl.clientHeight) {
        const desiredScroll =
          targetBtn.offsetTop - menuEl.clientHeight / 2 + targetBtn.offsetHeight / 2;
        menuEl.scrollTop = clamp(desiredScroll, 0, menuEl.scrollHeight - menuEl.clientHeight);
      }

      const pillRect = pillBtn.getBoundingClientRect();
      const pointerX =
        pointerEvent && typeof pointerEvent.clientX === "number"
          ? pointerEvent.clientX
          : pillRect.left + pillRect.width / 2;
      const pointerY =
        pointerEvent && typeof pointerEvent.clientY === "number"
          ? pointerEvent.clientY
          : pillRect.top + pillRect.height / 2;

      const visibleItemOffsetTop = targetBtn.offsetTop - menuEl.scrollTop;
      left = pointerX - 28;
      top = pointerY - (visibleItemOffsetTop + targetBtn.offsetHeight / 2);
    } else {
      left = anchorX;
      top = anchorY + 32;
      if (top + menuRect.height > window.innerHeight - margin) {
        top = anchorY - menuRect.height - 4;
      }
    }

    // Strict viewport clamping so the menu never renders off-screen.
    const maxLeft = Math.max(margin, window.innerWidth - menuRect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - menuRect.height - margin);
    left = clamp(left, margin, maxLeft);
    top = clamp(top, margin, maxTop);

    menuEl.style.left = left + "px";
    menuEl.style.top = top + "px";
  }

  function closeMenu() {
    if (menuEl) {
      menuEl.classList.remove("open");
    }
    isMenuOpen = false;
  }

  function hidePillAndMenu() {
    cancelHideMenuTimer();
    closeMenu();
    if (pillWrapperEl) {
      pillWrapperEl.classList.remove("visible");
    }
    currentSelectionText = "";
  }

  function hideTranslateCard() {
    if (translateCardEl) {
      translateCardEl.classList.remove("open");
    }
    isTranslateOpen = false;
    lastTranslatedText = "";
    lastSourceText = "";
  }

  function getSelectionAnchorRect() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        return rect;
      }
    }
    return null;
  }

  function positionTranslateCard(preferredPoint) {
    const margin = 12;
    const cardRect = translateCardEl.getBoundingClientRect();
    const selRect = getSelectionAnchorRect();

    let left;
    let top;

    if (selRect) {
      left = selRect.left;
      top = selRect.bottom + 8;
      if (top + cardRect.height > window.innerHeight - margin) {
        top = selRect.top - cardRect.height - 8;
      }
    } else if (preferredPoint) {
      left = preferredPoint.x;
      top = preferredPoint.y + 12;
    } else {
      left = (window.innerWidth - cardRect.width) / 2;
      top = 48;
    }

    left = clamp(left, margin, Math.max(margin, window.innerWidth - cardRect.width - margin));
    top = clamp(top, margin, Math.max(margin, window.innerHeight - cardRect.height - margin));

    translateCardEl.style.left = left + "px";
    translateCardEl.style.top = top + "px";
  }

  function requestTranslation(text, targetLang, useFallback) {
    const reqId = ++translateRequestSeq;
    lastTranslatedText = "";
    translateBodyEl.className = "translate-body loading";
    translateBodyEl.textContent = "Translating...";
    translateCopyBtn.textContent = "Copy";

    chrome.runtime.sendMessage(
      {
        type: "TRANSLATE_TEXT",
        text,
        targetLang,
        useFallback
      },
      (response) => {
        if (reqId !== translateRequestSeq || !isTranslateOpen) {
          return;
        }
        if (chrome.runtime.lastError || !response || !response.ok) {
          const errMsg =
            chrome.runtime.lastError?.message ||
            response?.error ||
            "Could not translate the selected text.";
          translateBodyEl.className = "translate-body error";
          translateBodyEl.textContent = errMsg;
          return;
        }

        const { translatedText, detectedLang, targetLang: finalTarget } = response.result;
        lastTranslatedText = translatedText;
        translateSourceEl.textContent = String(detectedLang || "auto").toUpperCase();

        if (finalTarget && translateLangSelectEl.querySelector('option[value="' + finalTarget + '"]')) {
          translateLangSelectEl.value = finalTarget;
        }

        translateBodyEl.className = "translate-body";
        translateBodyEl.textContent = translatedText || "(Empty translation)";
        positionTranslateCard(null);
      }
    );
  }

  function openTranslatePopover(text, preferredPoint) {
    const cleaned = String(text ?? "").trim();
    if (!cleaned) {
      return;
    }

    ensureDom();
    hidePillAndMenu();

    lastSourceText = cleaned;
    translateSourceEl.textContent = "AUTO";
    if (translateLangSelectEl.querySelector('option[value="' + translateSettings.targetLang + '"]')) {
      translateLangSelectEl.value = translateSettings.targetLang;
    }

    translateCardEl.classList.add("open");
    isTranslateOpen = true;
    positionTranslateCard(preferredPoint);

    requestTranslation(cleaned, translateSettings.targetLang, true);
  }

  function isEventInsideHost(event) {
    if (!hostEl) {
      return false;
    }
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    return path.includes(hostEl);
  }

  function getActiveSelectionText() {
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === "TEXTAREA" ||
        (active.tagName === "INPUT" &&
          /^(text|search|url|tel|email)$/i.test(active.type || "text")))
    ) {
      const start = active.selectionStart;
      const end = active.selectionEnd;
      if (typeof start === "number" && typeof end === "number" && end > start) {
        return active.value.slice(start, end).trim();
      }
    }

    const sel = window.getSelection();
    return sel ? sel.toString().trim() : "";
  }

  document.addEventListener(
    "mouseup",
    (event) => {
      if (!enabled || event.button !== 0 || isEventInsideHost(event)) {
        return;
      }

      const clientX = event.clientX;
      const clientY = event.clientY;

      setTimeout(() => {
        const text = getActiveSelectionText();
        if (text.length > 0) {
          currentSelectionText = text;
          showPillAt(clientX, clientY);
        } else {
          hidePillAndMenu();
        }
      }, 15);
    },
    true
  );

  document.addEventListener(
    "mousedown",
    (event) => {
      if (isEventInsideHost(event)) {
        return;
      }
      hidePillAndMenu();
      hideTranslateCard();
    },
    true
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hidePillAndMenu();
      hideTranslateCard();
    }
  });

  window.addEventListener(
    "scroll",
    (event) => {
      if (isEventInsideHost(event)) {
        return;
      }
      hidePillAndMenu();
    },
    true
  );

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === "OPEN_TRANSLATE_POPOVER") {
      openTranslatePopover(message.selectionText, null);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  loadInitialState();
})();

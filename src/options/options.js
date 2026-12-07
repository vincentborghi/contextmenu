// Full Options page logic: add, edit, reorder, delete, reset, and JSON import/export
// for both URL searches and generic form-autofill actions.

import {
  INCOGNITO_MODES,
  SEARCH_TYPES,
  STORAGE_KEYS,
  SUBMIT_MODES,
  TRANSLATE_LANGUAGES,
  createSearchId,
  getSearches,
  getTranslateSettings,
  getUiSettings,
  reorderList,
  resetDefaultSearches,
  sanitizeSearchList,
  saveSearches,
  saveTranslateSettings,
  saveUiSettings,
  validateSearchInput
} from "../shared/storage.js";

const addFormEl = document.getElementById("add-search-form");
const newTypeEl = document.getElementById("new-type");
const newNameEl = document.getElementById("new-name");
const newUrlEl = document.getElementById("new-url");
const newIncognitoEl = document.getElementById("new-incognito");
const newUrlLabelEl = document.getElementById("new-url-label");
const autofillFieldsEl = document.getElementById("autofill-fields");
const newSelectorEl = document.getElementById("new-selector");
const newTemplateEl = document.getElementById("new-template");
const newSubmitEl = document.getElementById("new-submit");
const newSubmitSelectorFieldEl = document.getElementById("new-submit-selector-field");
const newSubmitSelectorEl = document.getElementById("new-submit-selector");
const formHintEl = document.getElementById("form-hint");

const searchListEl = document.getElementById("search-list");
const totalCountEl = document.getElementById("total-count");
const emptyStateEl = document.getElementById("empty-state");
const statusBannerEl = document.getElementById("status-banner");
const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");
const importFileEl = document.getElementById("import-file");
const resetBtn = document.getElementById("reset-btn");
const togglePopoverEl = document.getElementById("toggle-selection-popover");
const defaultHoverItemEl = document.getElementById("default-hover-item");
const hoverDefaultSettingEl = document.getElementById("hover-default-setting");
const toggleIncognitoDefaultEl = document.getElementById("toggle-incognito-default");
const incognitoWarningEl = document.getElementById("incognito-permission-warning");
const addSeparatorBtn = document.getElementById("add-separator-btn");
const translatePositionEl = document.getElementById("translate-position");
const translateTargetLangEl = document.getElementById("translate-target-lang");
const translateFallbackLangEl = document.getElementById("translate-fallback-lang");

let searches = [];
let currentUiSettings = {
  selectionPopoverEnabled: true,
  defaultHoverItemId: "default-google",
  proposeIncognitoByDefault: false
};
let isIncognitoAllowed = true;
let currentTranslatePosition = "top";
let editingId = null;
let bannerTimer = null;
let draggedIndex = null;

function showBanner(message, type) {
  if (bannerTimer) {
    clearTimeout(bannerTimer);
  }
  statusBannerEl.textContent = message;
  statusBannerEl.className = "banner " + type;

  if (type === "success") {
    bannerTimer = setTimeout(() => {
      statusBannerEl.className = "banner hidden";
    }, 3500);
  }
}

function updateAddFormVisibility() {
  const isAutofill = newTypeEl.value === SEARCH_TYPES.AUTOFILL;
  autofillFieldsEl.classList.toggle("hidden", !isAutofill);

  if (isAutofill) {
    newUrlLabelEl.textContent = "Target Page URL";
    newUrlEl.placeholder = "https://gemini.google.com/app";
    formHintEl.textContent =
      "Tip: right-click any input on a website -> Inspect -> Copy -> Copy selector. Placeholders: %s (selection), %url, %title.";
  } else {
    newUrlLabelEl.textContent = "Search URL (must include %s)";
    newUrlEl.placeholder = "https://www.google.com/search?q=%s";
    formHintEl.textContent =
      "Example: https://www.google.com/search?q=%s - %s is replaced with the selected text.";
  }

  const isClickSubmit = isAutofill && newSubmitEl.value === SUBMIT_MODES.CLICK;
  newSubmitSelectorFieldEl.classList.toggle("hidden", !isClickSubmit);
}

function createDragHandle() {
  const handle = document.createElement("span");
  handle.className = "drag-handle";
  handle.title = "Drag to reorder";
  handle.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i += 1) {
    handle.appendChild(document.createElement("span"));
  }
  return handle;
}

function clearDragIndicators() {
  searchListEl.querySelectorAll(".drag-over-top, .drag-over-bottom, .dragging").forEach((el) => {
    el.classList.remove("drag-over-top", "drag-over-bottom", "dragging");
  });
}

function attachDragHandlers(li, index) {
  li.draggable = true;

  li.addEventListener("dragstart", (event) => {
    draggedIndex = index;
    li.classList.add("dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(index));
    }
  });

  li.addEventListener("dragover", (event) => {
    if (draggedIndex === null || draggedIndex === index) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }

    const rect = li.getBoundingClientRect();
    const isTopHalf = event.clientY < rect.top + rect.height / 2;
    li.classList.toggle("drag-over-top", isTopHalf);
    li.classList.toggle("drag-over-bottom", !isTopHalf);
  });

  li.addEventListener("dragleave", () => {
    li.classList.remove("drag-over-top", "drag-over-bottom");
  });

  li.addEventListener("drop", (event) => {
    event.preventDefault();
    if (draggedIndex === null || draggedIndex === index) {
      clearDragIndicators();
      return;
    }

    const rect = li.getBoundingClientRect();
    const isTopHalf = event.clientY < rect.top + rect.height / 2;
    let targetIndex = isTopHalf ? index : index + 1;
    if (draggedIndex < targetIndex) {
      targetIndex -= 1;
    }

    const fromIndex = draggedIndex;
    draggedIndex = null;
    clearDragIndicators();

    reorderSearch(fromIndex, targetIndex).catch((err) => {
      console.error("Failed to reorder searches:", err);
      showBanner("Could not reorder actions.", "error");
    });
  });

  li.addEventListener("dragend", () => {
    draggedIndex = null;
    clearDragIndicators();
  });
}

function updateIncognitoWarning() {
  const anyIncognitoRequested =
    currentUiSettings.proposeIncognitoByDefault ||
    searches.some((item) => item.incognitoOption === INCOGNITO_MODES.SHOW);
  const showWarning = Boolean(
    togglePopoverEl.checked && anyIncognitoRequested && !isIncognitoAllowed
  );
  incognitoWarningEl.classList.toggle("hidden", !showWarning);
}

function renderDefaultHoverOptions() {
  defaultHoverItemEl.textContent = "";

  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = "None (open menu below icon)";
  defaultHoverItemEl.appendChild(noneOpt);

  if (currentTranslatePosition !== "hidden") {
    const translateOpt = document.createElement("option");
    translateOpt.value = "action:quick-translate";
    translateOpt.textContent = "Quick Translate";
    defaultHoverItemEl.appendChild(translateOpt);
  }

  for (const item of searches) {
    if (item.type === SEARCH_TYPES.SEPARATOR) {
      continue;
    }
    const opt = document.createElement("option");
    opt.value = item.id;
    opt.textContent = item.name;
    defaultHoverItemEl.appendChild(opt);
  }

  const targetValue = currentUiSettings.defaultHoverItemId;
  const hasMatch = Array.from(defaultHoverItemEl.options).some((opt) => opt.value === targetValue);
  defaultHoverItemEl.value = hasMatch ? targetValue : "";

  hoverDefaultSettingEl.classList.toggle("hidden", !togglePopoverEl.checked);
  updateIncognitoWarning();
}

function renderSearches() {
  const actionCount = searches.filter((item) => item.type !== SEARCH_TYPES.SEPARATOR).length;
  totalCountEl.textContent = String(actionCount);
  searchListEl.textContent = "";
  renderDefaultHoverOptions();

  if (searches.length === 0) {
    emptyStateEl.classList.remove("hidden");
    return;
  }

  emptyStateEl.classList.add("hidden");

  searches.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = "search-row";

    if (item.type === SEARCH_TYPES.SEPARATOR) {
      li.classList.add("separator-row");
      renderSeparatorRow(li, item, index);
    } else if (editingId === item.id) {
      li.classList.add("editing");
      renderEditRow(li, item);
    } else {
      renderReadRow(li, item, index);
    }

    searchListEl.appendChild(li);
  });
}

function createActionIconSvg(kind) {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const addPath = (d) => {
    const p = document.createElementNS(svgNS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  };

  if (kind === "up") {
    addPath("M18 15l-6-6-6 6");
  } else if (kind === "down") {
    addPath("M6 9l6 6 6-6");
  } else if (kind === "edit") {
    addPath("M12 20h9");
    addPath("M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z");
  } else if (kind === "delete") {
    addPath("M3 6h18");
    addPath("M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2");
    addPath("M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6");
    addPath("M10 11v6");
    addPath("M14 11v6");
  }

  return svg;
}

function createIconButton(kind, label, variantClass, onClick, disabled = false) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn " + variantClass + " btn-icon";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.disabled = disabled;
  btn.appendChild(createActionIconSvg(kind));
  btn.addEventListener("click", onClick);
  return btn;
}

function renderSeparatorRow(li, item, index) {
  const handle = createDragHandle();

  const preview = document.createElement("div");
  preview.className = "separator-preview";

  const leftLine = document.createElement("span");
  leftLine.className = "separator-line";

  const label = document.createElement("span");
  label.className = "separator-label";
  label.textContent = "Separator";

  const rightLine = document.createElement("span");
  rightLine.className = "separator-line";

  preview.appendChild(leftLine);
  preview.appendChild(label);
  preview.appendChild(rightLine);

  const actions = document.createElement("div");
  actions.className = "search-row-actions";

  const upBtn = createIconButton("up", "Move up", "btn-secondary", () => moveSearch(index, -1), index === 0);
  const downBtn = createIconButton(
    "down",
    "Move down",
    "btn-secondary",
    () => moveSearch(index, 1),
    index === searches.length - 1
  );
  const deleteBtn = createIconButton("delete", "Delete separator", "btn-danger-outline", () => deleteSearch(item.id));

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(deleteBtn);

  li.appendChild(handle);
  li.appendChild(preview);
  li.appendChild(actions);

  attachDragHandlers(li, index);
}

function renderReadRow(li, item, index) {
  const handle = createDragHandle();

  const main = document.createElement("div");
  main.className = "search-row-main";

  const nameEl = document.createElement("div");
  nameEl.className = "search-row-name";
  nameEl.textContent = item.name;

  if (item.type === SEARCH_TYPES.AUTOFILL) {
    const pill = document.createElement("span");
    pill.className = "type-pill type-pill-autofill";
    pill.textContent = "Autofill";
    nameEl.appendChild(pill);
  }

  const incogPill = document.createElement("span");
  if (item.incognitoOption === INCOGNITO_MODES.SHOW) {
    incogPill.className = "type-pill type-pill-incognito-on";
    incogPill.textContent = "Incognito: Always";
    incogPill.title = "Always propose Incognito icon for this item";
  } else if (item.incognitoOption === INCOGNITO_MODES.HIDE) {
    incogPill.className = "type-pill type-pill-incognito-off";
    incogPill.textContent = "Incognito: Never";
    incogPill.title = "Never propose Incognito icon for this item";
  } else {
    incogPill.className = "type-pill type-pill-incognito-default";
    incogPill.textContent = "Incognito: Default";
    incogPill.title = currentUiSettings.proposeIncognitoByDefault
      ? "Follows global default (currently enabled)"
      : "Follows global default (currently disabled)";
  }
  nameEl.appendChild(incogPill);

  const urlEl = document.createElement("div");
  urlEl.className = "search-row-url";
  urlEl.textContent = item.url;

  main.appendChild(nameEl);
  main.appendChild(urlEl);

  if (item.type === SEARCH_TYPES.AUTOFILL) {
    const metaEl = document.createElement("div");
    metaEl.className = "search-row-meta";
    metaEl.textContent =
      "Template: " + item.template + " | Submit: " + item.submit + " | Selector: " + item.selector;
    main.appendChild(metaEl);
  }

  const actions = document.createElement("div");
  actions.className = "search-row-actions";

  const upBtn = createIconButton("up", "Move up", "btn-secondary", () => moveSearch(index, -1), index === 0);
  const downBtn = createIconButton(
    "down",
    "Move down",
    "btn-secondary",
    () => moveSearch(index, 1),
    index === searches.length - 1
  );
  const editBtn = createIconButton("edit", "Edit " + item.name, "btn-secondary", () => {
    editingId = item.id;
    renderSearches();
  });
  const deleteBtn = createIconButton("delete", "Delete " + item.name, "btn-danger-outline", () =>
    deleteSearch(item.id)
  );

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  li.appendChild(handle);
  li.appendChild(main);
  li.appendChild(actions);

  attachDragHandlers(li, index);
}

function createFieldWrapper(labelText, controlEl) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";
  const label = document.createElement("label");
  label.textContent = labelText;
  wrapper.appendChild(label);
  wrapper.appendChild(controlEl);
  return wrapper;
}

function renderEditRow(li, item) {
  const container = document.createElement("div");
  container.className = "edit-container";

  const topGrid = document.createElement("div");
  topGrid.className = "edit-grid";

  const typeSelect = document.createElement("select");
  const optUrl = document.createElement("option");
  optUrl.value = SEARCH_TYPES.URL;
  optUrl.textContent = "URL Search";
  const optAutofill = document.createElement("option");
  optAutofill.value = SEARCH_TYPES.AUTOFILL;
  optAutofill.textContent = "Form Autofill";
  typeSelect.appendChild(optUrl);
  typeSelect.appendChild(optAutofill);
  typeSelect.value = item.type === SEARCH_TYPES.AUTOFILL ? SEARCH_TYPES.AUTOFILL : SEARCH_TYPES.URL;

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value = item.name;

  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.value = item.url;

  const incognitoSelect = document.createElement("select");
  [
    [INCOGNITO_MODES.DEFAULT, "Use default"],
    [INCOGNITO_MODES.SHOW, "Always show"],
    [INCOGNITO_MODES.HIDE, "Never show"]
  ].forEach(([val, label]) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = label;
    incognitoSelect.appendChild(opt);
  });
  incognitoSelect.value = item.incognitoOption || INCOGNITO_MODES.DEFAULT;

  topGrid.appendChild(createFieldWrapper("Mode", typeSelect));
  topGrid.appendChild(createFieldWrapper("Name", nameInput));
  topGrid.appendChild(createFieldWrapper("URL", urlInput));
  topGrid.appendChild(createFieldWrapper("Incognito Icon", incognitoSelect));

  const autofillGrid = document.createElement("div");
  autofillGrid.className = "edit-autofill-grid";

  const selectorInput = document.createElement("input");
  selectorInput.type = "text";
  selectorInput.value = item.selector ?? "";
  selectorInput.placeholder = 'textarea, [contenteditable="true"]';

  const templateInput = document.createElement("input");
  templateInput.type = "text";
  templateInput.value = item.template ?? "%s";
  templateInput.placeholder = "%s";

  const submitSelect = document.createElement("select");
  [
    [SUBMIT_MODES.NONE, "None (prefill only)"],
    [SUBMIT_MODES.ENTER, "Press Enter"],
    [SUBMIT_MODES.CLICK, "Click Button"]
  ].forEach(([val, label]) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = label;
    submitSelect.appendChild(opt);
  });
  submitSelect.value = item.submit ?? SUBMIT_MODES.NONE;

  const submitSelectorInput = document.createElement("input");
  submitSelectorInput.type = "text";
  submitSelectorInput.value = item.submitSelector ?? "";
  submitSelectorInput.placeholder = 'button[type="submit"]';

  const submitSelectorWrapper = createFieldWrapper("Submit Button CSS Selector", submitSelectorInput);

  autofillGrid.appendChild(createFieldWrapper("Target Field CSS Selector", selectorInput));
  autofillGrid.appendChild(createFieldWrapper("Text Template (%s, %url, %title)", templateInput));
  autofillGrid.appendChild(createFieldWrapper("Auto-Submit", submitSelect));
  autofillGrid.appendChild(submitSelectorWrapper);

  const helpTemplate = document.querySelector("#autofill-fields .selector-help");
  if (helpTemplate) {
    const editHelp = helpTemplate.cloneNode(true);
    editHelp.open = false;
    autofillGrid.appendChild(editHelp);
  }

  const syncEditVisibility = () => {
    const isAutofill = typeSelect.value === SEARCH_TYPES.AUTOFILL;
    autofillGrid.classList.toggle("hidden", !isAutofill);
    submitSelectorWrapper.classList.toggle("hidden", !isAutofill || submitSelect.value !== SUBMIT_MODES.CLICK);
  };

  typeSelect.addEventListener("change", syncEditVisibility);
  submitSelect.addEventListener("change", syncEditVisibility);
  syncEditVisibility();

  const actions = document.createElement("div");
  actions.className = "edit-actions";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary btn-sm";
  saveBtn.textContent = "Save";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary btn-sm";
  cancelBtn.textContent = "Cancel";

  const commitEdit = async () => {
    const validation = validateSearchInput({
      type: typeSelect.value,
      name: nameInput.value,
      url: urlInput.value,
      incognitoOption: incognitoSelect.value,
      selector: selectorInput.value,
      template: templateInput.value,
      submit: submitSelect.value,
      submitSelector: submitSelectorInput.value
    });

    if (!validation.valid) {
      showBanner(validation.error, "error");
      return;
    }

    searches = searches.map((entry) =>
      entry.id === item.id ? { id: entry.id, ...validation.cleaned } : entry
    );
    editingId = null;
    await saveSearches(searches);
    renderSearches();
    showBanner("Action updated.", "success");
  };

  saveBtn.addEventListener("click", () => {
    commitEdit().catch((err) => {
      console.error("Failed to save edit:", err);
      showBanner("Could not save changes.", "error");
    });
  });

  cancelBtn.addEventListener("click", () => {
    editingId = null;
    renderSearches();
  });

  const onKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveBtn.click();
    } else if (event.key === "Escape") {
      cancelBtn.click();
    }
  };

  [nameInput, urlInput, selectorInput, templateInput, submitSelectorInput].forEach((input) => {
    input.addEventListener("keydown", onKeyDown);
  });

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);

  container.appendChild(topGrid);
  container.appendChild(autofillGrid);
  container.appendChild(actions);
  li.appendChild(container);

  queueMicrotask(() => nameInput.focus());
}

async function reorderSearch(fromIndex, toIndex) {
  const next = reorderList(searches, fromIndex, toIndex);
  if (!next) {
    return;
  }

  searches = next;
  await saveSearches(searches);
  renderSearches();
}

async function moveSearch(index, delta) {
  await reorderSearch(index, index + delta);
}

async function deleteSearch(id) {
  searches = searches.filter((item) => item.id !== id);
  if (editingId === id) {
    editingId = null;
  }
  await saveSearches(searches);
  renderSearches();
  showBanner("Action removed.", "success");
}

async function handleAddSubmit(event) {
  event.preventDefault();

  const validation = validateSearchInput({
    type: newTypeEl.value,
    name: newNameEl.value,
    url: newUrlEl.value,
    incognitoOption: newIncognitoEl.value,
    selector: newSelectorEl.value,
    template: newTemplateEl.value,
    submit: newSubmitEl.value,
    submitSelector: newSubmitSelectorEl.value
  });

  if (!validation.valid) {
    showBanner(validation.error, "error");
    return;
  }

  const newEntry = {
    id: createSearchId(),
    ...validation.cleaned
  };

  searches = [...searches, newEntry];
  await saveSearches(searches);
  renderSearches();

  addFormEl.reset();
  newTemplateEl.value = "%s";
  updateAddFormVisibility();
  newNameEl.focus();
  showBanner("Action added.", "success");
}

function handleExport() {
  const payload = {
    version: 2,
    searchEngines: searches
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "contextmenu-searches.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);

  showBanner("Configuration exported.", "success");
}

async function handleImportFile(file) {
  if (!file) {
    return;
  }

  let parsed;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch {
    showBanner("Invalid JSON file.", "error");
    return;
  }

  const rawList = Array.isArray(parsed) ? parsed : parsed?.searchEngines;
  const sanitized = sanitizeSearchList(rawList);

  if (!sanitized || sanitized.length === 0) {
    showBanner("No valid entries found in the imported file.", "error");
    return;
  }

  searches = sanitized;
  editingId = null;
  await saveSearches(searches);
  renderSearches();
  showBanner("Imported " + sanitized.length + " entries.", "success");
}

async function handleReset() {
  const confirmed = window.confirm("Reset all actions to the built-in default list?");
  if (!confirmed) {
    return;
  }

  editingId = null;
  searches = await resetDefaultSearches();
  renderSearches();
  showBanner("Restored default actions.", "success");
}

newTypeEl.addEventListener("change", updateAddFormVisibility);
newSubmitEl.addEventListener("change", updateAddFormVisibility);
updateAddFormVisibility();

addFormEl.addEventListener("submit", (event) => {
  handleAddSubmit(event).catch((err) => {
    console.error("Failed to add action:", err);
    showBanner("Could not add action.", "error");
  });
});

exportBtn.addEventListener("click", handleExport);

importBtn.addEventListener("click", () => {
  importFileEl.value = "";
  importFileEl.click();
});

importFileEl.addEventListener("change", () => {
  const file = importFileEl.files?.[0];
  handleImportFile(file).catch((err) => {
    console.error("Failed to import JSON:", err);
    showBanner("Could not import file.", "error");
  });
});

async function handleAddSeparator() {
  const newEntry = {
    id: createSearchId(),
    type: SEARCH_TYPES.SEPARATOR
  };
  searches = [...searches, newEntry];
  await saveSearches(searches);
  renderSearches();
  showBanner("Separator added. Drag it or use Up/Down to position it.", "success");
}

addSeparatorBtn.addEventListener("click", () => {
  handleAddSeparator().catch((err) => {
    console.error("Failed to add separator:", err);
    showBanner("Could not add separator.", "error");
  });
});

resetBtn.addEventListener("click", () => {
  handleReset().catch((err) => {
    console.error("Failed to reset defaults:", err);
    showBanner("Could not reset defaults.", "error");
  });
});

function populateLanguageSelects() {
  translateTargetLangEl.textContent = "";
  translateFallbackLangEl.textContent = "";

  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = "Disabled";
  translateFallbackLangEl.appendChild(noneOpt);

  for (const lang of TRANSLATE_LANGUAGES) {
    const targetOpt = document.createElement("option");
    targetOpt.value = lang.code;
    targetOpt.textContent = lang.label;
    translateTargetLangEl.appendChild(targetOpt);

    const fallbackOpt = document.createElement("option");
    fallbackOpt.value = lang.code;
    fallbackOpt.textContent = lang.label;
    translateFallbackLangEl.appendChild(fallbackOpt);
  }
}

function applyTranslateSettingsToUi(settings) {
  currentTranslatePosition = settings.position;
  translatePositionEl.value = settings.position;
  translateTargetLangEl.value = settings.targetLang;
  translateFallbackLangEl.value = settings.fallbackLang;
  renderDefaultHoverOptions();
}

async function handleTranslateSettingsChange() {
  currentTranslatePosition = translatePositionEl.value;
  await saveTranslateSettings({
    position: translatePositionEl.value,
    targetLang: translateTargetLangEl.value,
    fallbackLang: translateFallbackLangEl.value
  });
  renderDefaultHoverOptions();
  showBanner("Quick Translate settings saved.", "success");
}

populateLanguageSelects();

[translatePositionEl, translateTargetLangEl, translateFallbackLangEl].forEach((selectEl) => {
  selectEl.addEventListener("change", () => {
    handleTranslateSettingsChange().catch((err) => {
      console.error("Failed to save translate settings:", err);
      showBanner("Could not save Quick Translate settings.", "error");
    });
  });
});

togglePopoverEl.addEventListener("change", () => {
  currentUiSettings = {
    ...currentUiSettings,
    selectionPopoverEnabled: togglePopoverEl.checked
  };
  renderDefaultHoverOptions();
  saveUiSettings({ selectionPopoverEnabled: togglePopoverEl.checked })
    .then(() => {
      showBanner(
        togglePopoverEl.checked
          ? "Floating selection quick-menu enabled."
          : "Floating selection quick-menu disabled.",
        "success"
      );
    })
    .catch((err) => {
      console.error("Failed to save UI settings:", err);
      showBanner("Could not save setting.", "error");
    });
});

defaultHoverItemEl.addEventListener("change", () => {
  currentUiSettings = {
    ...currentUiSettings,
    defaultHoverItemId: defaultHoverItemEl.value
  };
  saveUiSettings({ defaultHoverItemId: defaultHoverItemEl.value })
    .then(() => {
      showBanner("Default hover item saved.", "success");
    })
    .catch((err) => {
      console.error("Failed to save default hover item:", err);
      showBanner("Could not save default hover item.", "error");
    });
});

toggleIncognitoDefaultEl.addEventListener("change", () => {
  currentUiSettings = {
    ...currentUiSettings,
    proposeIncognitoByDefault: toggleIncognitoDefaultEl.checked
  };
  updateIncognitoWarning();
  if (!editingId) {
    renderSearches();
  }
  saveUiSettings({ proposeIncognitoByDefault: toggleIncognitoDefaultEl.checked })
    .then(() => {
      showBanner(
        toggleIncognitoDefaultEl.checked
          ? "Incognito icon enabled by default."
          : "Incognito icon disabled by default.",
        "success"
      );
    })
    .catch((err) => {
      console.error("Failed to save incognito setting:", err);
      showBanner("Could not save incognito setting.", "error");
    });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") {
    return;
  }
  if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.SEARCH_ENGINES)) {
    getSearches()
      .then((loaded) => {
        searches = loaded;
        renderSearches();
      })
      .catch((err) => console.error("Failed to reload searches:", err));
  }
  if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.UI_SETTINGS)) {
    getUiSettings()
      .then((settings) => {
        currentUiSettings = settings;
        togglePopoverEl.checked = settings.selectionPopoverEnabled;
        toggleIncognitoDefaultEl.checked = settings.proposeIncognitoByDefault;
        renderDefaultHoverOptions();
      })
      .catch((err) => console.error("Failed to reload UI settings:", err));
  }
  if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.TRANSLATE_SETTINGS)) {
    getTranslateSettings()
      .then(applyTranslateSettingsToUi)
      .catch((err) => console.error("Failed to reload translate settings:", err));
  }
});

function checkIncognitoPermission() {
  return new Promise((resolve) => {
    if (chrome.extension && typeof chrome.extension.isAllowedIncognitoAccess === "function") {
      chrome.extension.isAllowedIncognitoAccess((allowed) => resolve(Boolean(allowed)));
    } else {
      resolve(true);
    }
  });
}

Promise.all([getSearches(), getUiSettings(), getTranslateSettings(), checkIncognitoPermission()])
  .then(([loadedSearches, uiSettings, translateSettings, incognitoAllowed]) => {
    searches = loadedSearches;
    currentUiSettings = uiSettings;
    isIncognitoAllowed = incognitoAllowed;
    togglePopoverEl.checked = uiSettings.selectionPopoverEnabled;
    toggleIncognitoDefaultEl.checked = uiSettings.proposeIncognitoByDefault;
    applyTranslateSettingsToUi(translateSettings);
    renderSearches();
  })
  .catch((err) => {
    console.error("Failed to load settings:", err);
    showBanner("Could not load actions.", "error");
  });

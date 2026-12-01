// Full Options page logic: add, edit, reorder, delete, reset, and JSON import/export.

import {
  STORAGE_KEYS,
  createSearchId,
  getSearches,
  resetDefaultSearches,
  sanitizeSearchList,
  saveSearches,
  validateSearchInput
} from "../shared/storage.js";

const addFormEl = document.getElementById("add-search-form");
const newNameEl = document.getElementById("new-name");
const newUrlEl = document.getElementById("new-url");
const searchListEl = document.getElementById("search-list");
const totalCountEl = document.getElementById("total-count");
const emptyStateEl = document.getElementById("empty-state");
const statusBannerEl = document.getElementById("status-banner");
const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");
const importFileEl = document.getElementById("import-file");
const resetBtn = document.getElementById("reset-btn");

let searches = [];
let editingId = null;
let bannerTimer = null;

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

function renderSearches() {
  totalCountEl.textContent = String(searches.length);
  searchListEl.textContent = "";

  if (searches.length === 0) {
    emptyStateEl.classList.remove("hidden");
    return;
  }

  emptyStateEl.classList.add("hidden");

  searches.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = "search-row";

    if (editingId === item.id) {
      renderEditRow(li, item);
    } else {
      renderReadRow(li, item, index);
    }

    searchListEl.appendChild(li);
  });
}

function renderReadRow(li, item, index) {
  const main = document.createElement("div");
  main.className = "search-row-main";

  const nameEl = document.createElement("div");
  nameEl.className = "search-row-name";
  nameEl.textContent = item.name;

  const urlEl = document.createElement("div");
  urlEl.className = "search-row-url";
  urlEl.textContent = item.url;

  main.appendChild(nameEl);
  main.appendChild(urlEl);

  const actions = document.createElement("div");
  actions.className = "search-row-actions";

  const upBtn = document.createElement("button");
  upBtn.type = "button";
  upBtn.className = "btn btn-secondary btn-sm";
  upBtn.textContent = "Up";
  upBtn.disabled = index === 0;
  upBtn.title = "Move up";
  upBtn.addEventListener("click", () => moveSearch(index, -1));

  const downBtn = document.createElement("button");
  downBtn.type = "button";
  downBtn.className = "btn btn-secondary btn-sm";
  downBtn.textContent = "Down";
  downBtn.disabled = index === searches.length - 1;
  downBtn.title = "Move down";
  downBtn.addEventListener("click", () => moveSearch(index, 1));

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "btn btn-secondary btn-sm";
  editBtn.textContent = "Edit";
  editBtn.addEventListener("click", () => {
    editingId = item.id;
    renderSearches();
  });

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "btn btn-danger-outline btn-sm";
  deleteBtn.textContent = "Delete";
  deleteBtn.addEventListener("click", () => deleteSearch(item.id));

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  li.appendChild(main);
  li.appendChild(actions);
}

function renderEditRow(li, item) {
  const grid = document.createElement("div");
  grid.className = "edit-grid";

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value = item.name;
  nameInput.setAttribute("aria-label", "Search name");

  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.value = item.url;
  urlInput.setAttribute("aria-label", "Search URL");

  grid.appendChild(nameInput);
  grid.appendChild(urlInput);

  const actions = document.createElement("div");
  actions.className = "search-row-actions";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary btn-sm";
  saveBtn.textContent = "Save";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary btn-sm";
  cancelBtn.textContent = "Cancel";

  const commitEdit = async () => {
    const validation = validateSearchInput(nameInput.value, urlInput.value);
    if (!validation.valid) {
      showBanner(validation.error, "error");
      return;
    }

    searches = searches.map((entry) =>
      entry.id === item.id
        ? { ...entry, name: validation.cleaned.name, url: validation.cleaned.url }
        : entry
    );
    editingId = null;
    await saveSearches(searches);
    renderSearches();
    showBanner("Search updated.", "success");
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

  nameInput.addEventListener("keydown", onKeyDown);
  urlInput.addEventListener("keydown", onKeyDown);

  actions.appendChild(saveBtn);
  actions.appendChild(cancelBtn);

  li.appendChild(grid);
  li.appendChild(actions);

  queueMicrotask(() => nameInput.focus());
}

async function moveSearch(index, delta) {
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= searches.length) {
    return;
  }

  const next = [...searches];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  searches = next;

  await saveSearches(searches);
  renderSearches();
}

async function deleteSearch(id) {
  searches = searches.filter((item) => item.id !== id);
  if (editingId === id) {
    editingId = null;
  }
  await saveSearches(searches);
  renderSearches();
  showBanner("Search removed.", "success");
}

async function handleAddSubmit(event) {
  event.preventDefault();

  const validation = validateSearchInput(newNameEl.value, newUrlEl.value);
  if (!validation.valid) {
    showBanner(validation.error, "error");
    return;
  }

  const newEntry = {
    id: createSearchId(),
    name: validation.cleaned.name,
    url: validation.cleaned.url
  };

  searches = [...searches, newEntry];
  await saveSearches(searches);
  renderSearches();

  addFormEl.reset();
  newNameEl.focus();
  showBanner("Search added.", "success");
}

function handleExport() {
  const payload = {
    version: 1,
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
    showBanner("No valid search entries found in the imported file.", "error");
    return;
  }

  searches = sanitized;
  editingId = null;
  await saveSearches(searches);
  renderSearches();
  showBanner("Imported " + sanitized.length + " search entries.", "success");
}

async function handleReset() {
  const confirmed = window.confirm("Reset all searches to the default list (Google, Google Maps, Google Drive)?");
  if (!confirmed) {
    return;
  }

  editingId = null;
  searches = await resetDefaultSearches();
  renderSearches();
  showBanner("Restored default searches.", "success");
}

addFormEl.addEventListener("submit", (event) => {
  handleAddSubmit(event).catch((err) => {
    console.error("Failed to add search:", err);
    showBanner("Could not add search.", "error");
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

resetBtn.addEventListener("click", () => {
  handleReset().catch((err) => {
    console.error("Failed to reset defaults:", err);
    showBanner("Could not reset defaults.", "error");
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.SEARCH_ENGINES)) {
    getSearches()
      .then((loaded) => {
        searches = loaded;
        renderSearches();
      })
      .catch((err) => console.error("Failed to reload searches:", err));
  }
});

getSearches()
  .then((loaded) => {
    searches = loaded;
    renderSearches();
  })
  .catch((err) => {
    console.error("Failed to load searches:", err);
    showBanner("Could not load searches.", "error");
  });

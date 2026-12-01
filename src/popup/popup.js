// Popup UI logic for viewing, reordering, quick-adding, and deleting contextual searches.

import {
  SEARCH_TYPES,
  STORAGE_KEYS,
  createSearchId,
  getSearches,
  reorderList,
  saveSearches,
  validateSearchInput
} from "../shared/storage.js";

const searchListEl = document.getElementById("search-list");
const searchCountEl = document.getElementById("search-count");
const emptyStateEl = document.getElementById("empty-state");
const formEl = document.getElementById("quick-add-form");
const nameInputEl = document.getElementById("search-name");
const urlInputEl = document.getElementById("search-url");
const messageEl = document.getElementById("form-message");
const openOptionsBtn = document.getElementById("open-options-btn");
const addSeparatorBtn = document.getElementById("add-separator-btn");

let currentSearches = [];
let draggedIndex = null;

function showMessage(text, type) {
  messageEl.textContent = text;
  messageEl.className = "message " + type;
}

function clearMessage() {
  messageEl.textContent = "";
  messageEl.className = "message hidden";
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

async function applyReorder(fromIndex, toIndex) {
  const updated = reorderList(currentSearches, fromIndex, toIndex);
  if (!updated) {
    return;
  }
  clearMessage();
  await saveSearches(updated);
  renderList(updated);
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

    applyReorder(fromIndex, targetIndex).catch((err) => {
      console.error("Failed to reorder searches:", err);
      showMessage("Could not reorder searches.", "error");
    });
  });

  li.addEventListener("dragend", () => {
    draggedIndex = null;
    clearDragIndicators();
  });
}

function renderList(searches) {
  currentSearches = searches;
  const actionCount = searches.filter((item) => item.type !== SEARCH_TYPES.SEPARATOR).length;
  searchCountEl.textContent = String(actionCount);
  searchListEl.textContent = "";

  if (searches.length === 0) {
    emptyStateEl.classList.remove("hidden");
    return;
  }

  emptyStateEl.classList.add("hidden");

  searches.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = "search-item";

    const handle = createDragHandle();
    li.appendChild(handle);

    if (item.type === SEARCH_TYPES.SEPARATOR) {
      li.classList.add("separator-item");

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
      li.appendChild(preview);
    } else {
      const info = document.createElement("div");
      info.className = "search-info";

      const nameEl = document.createElement("div");
      nameEl.className = "search-name";
      nameEl.textContent = item.name;

      if (item.type === SEARCH_TYPES.AUTOFILL) {
        const pill = document.createElement("span");
        pill.className = "type-pill";
        pill.textContent = "Autofill";
        nameEl.appendChild(pill);
      }

      const urlEl = document.createElement("div");
      urlEl.className = "search-url";
      urlEl.textContent = item.type === SEARCH_TYPES.AUTOFILL ? item.url + " | " + item.template : item.url;
      urlEl.title = urlEl.textContent;

      info.appendChild(nameEl);
      info.appendChild(urlEl);
      li.appendChild(info);
    }

    const actions = document.createElement("div");
    actions.className = "search-actions";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "btn btn-move";
    upBtn.textContent = "Up";
    upBtn.title = "Move up";
    upBtn.disabled = index === 0;
    upBtn.addEventListener("click", () => {
      applyReorder(index, index - 1).catch((err) => {
        console.error("Failed to move search up:", err);
        showMessage("Could not reorder searches.", "error");
      });
    });

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "btn btn-move";
    downBtn.textContent = "Down";
    downBtn.title = "Move down";
    downBtn.disabled = index === searches.length - 1;
    downBtn.addEventListener("click", () => {
      applyReorder(index, index + 1).catch((err) => {
        console.error("Failed to move search down:", err);
        showMessage("Could not reorder searches.", "error");
      });
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-icon-danger";
    deleteBtn.textContent = "Remove";
    deleteBtn.title = item.type === SEARCH_TYPES.SEPARATOR ? "Remove separator" : "Remove " + item.name;
    deleteBtn.addEventListener("click", () => handleDelete(item.id));

    actions.appendChild(upBtn);
    actions.appendChild(downBtn);
    actions.appendChild(deleteBtn);

    li.appendChild(actions);

    attachDragHandlers(li, index);
    searchListEl.appendChild(li);
  });
}

async function handleDelete(id) {
  clearMessage();
  const updated = currentSearches.filter((item) => item.id !== id);
  await saveSearches(updated);
  renderList(updated);
}

async function handleQuickAdd(event) {
  event.preventDefault();
  clearMessage();

  const validation = validateSearchInput(nameInputEl.value, urlInputEl.value);
  if (!validation.valid) {
    showMessage(validation.error, "error");
    return;
  }

  const newEntry = {
    id: createSearchId(),
    ...validation.cleaned
  };

  const updated = [...currentSearches, newEntry];
  await saveSearches(updated);
  renderList(updated);

  formEl.reset();
  nameInputEl.focus();
  showMessage("Search added to context menu.", "success");
}

async function handleAddSeparator() {
  clearMessage();
  const newEntry = {
    id: createSearchId(),
    type: SEARCH_TYPES.SEPARATOR
  };
  const updated = [...currentSearches, newEntry];
  await saveSearches(updated);
  renderList(updated);
  showMessage("Separator added. Drag or use Up/Down to position it.", "success");
}

addSeparatorBtn.addEventListener("click", () => {
  handleAddSeparator().catch((err) => {
    console.error("Failed to add separator:", err);
    showMessage("Could not add separator.", "error");
  });
});

openOptionsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

formEl.addEventListener("submit", (event) => {
  handleQuickAdd(event).catch((err) => {
    console.error("Failed to add search:", err);
    showMessage("Could not save search.", "error");
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.SEARCH_ENGINES)) {
    getSearches().then(renderList).catch((err) => console.error("Failed to reload searches:", err));
  }
});

getSearches()
  .then(renderList)
  .catch((err) => {
    console.error("Failed to load searches:", err);
    showMessage("Could not load searches.", "error");
  });

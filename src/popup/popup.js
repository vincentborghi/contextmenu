// Popup UI logic for viewing, quick-adding, and deleting contextual searches.

import {
  STORAGE_KEYS,
  createSearchId,
  getSearches,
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

let currentSearches = [];

function showMessage(text, type) {
  messageEl.textContent = text;
  messageEl.className = "message " + type;
}

function clearMessage() {
  messageEl.textContent = "";
  messageEl.className = "message hidden";
}

function renderList(searches) {
  currentSearches = searches;
  searchCountEl.textContent = String(searches.length);
  searchListEl.textContent = "";

  if (searches.length === 0) {
    emptyStateEl.classList.remove("hidden");
    return;
  }

  emptyStateEl.classList.add("hidden");

  for (const item of searches) {
    const li = document.createElement("li");
    li.className = "search-item";

    const info = document.createElement("div");
    info.className = "search-info";

    const nameEl = document.createElement("div");
    nameEl.className = "search-name";
    nameEl.textContent = item.name;

    const urlEl = document.createElement("div");
    urlEl.className = "search-url";
    urlEl.textContent = item.url;
    urlEl.title = item.url;

    info.appendChild(nameEl);
    info.appendChild(urlEl);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-icon-danger";
    deleteBtn.textContent = "Remove";
    deleteBtn.title = "Remove " + item.name;
    deleteBtn.addEventListener("click", () => handleDelete(item.id));

    li.appendChild(info);
    li.appendChild(deleteBtn);
    searchListEl.appendChild(li);
  }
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
    name: validation.cleaned.name,
    url: validation.cleaned.url
  };

  const updated = [...currentSearches, newEntry];
  await saveSearches(updated);
  renderList(updated);

  formEl.reset();
  nameInputEl.focus();
  showMessage("Search added to context menu.", "success");
}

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

// Generic form autofill engine executed via chrome.scripting.executeScript.

const TAB_LOAD_TIMEOUT_MS = 20000;

function waitForTabComplete(tabId, timeoutMs = TAB_LOAD_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;

    const cleanupAndResolve = (ok) => {
      if (settled) {
        return;
      }
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timerId);
      resolve(ok);
    };

    const onUpdated = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        cleanupAndResolve(true);
      }
    };

    const onRemoved = (removedTabId) => {
      if (removedTabId === tabId) {
        cleanupAndResolve(false);
      }
    };

    const timerId = setTimeout(() => cleanupAndResolve(false), timeoutMs);

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);

    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        cleanupAndResolve(false);
        return;
      }
      if (tab.status === "complete") {
        cleanupAndResolve(true);
      }
    });
  });
}

/**
 * Self-contained function serialized and injected into the target tab.
 * Must not reference any outer-scope bindings.
 */
function runAutofillInPage(payload) {
  const MAX_WAIT_MS = 15000;
  const SUBMIT_WAIT_MS = 5000;
  const POLL_INTERVAL_MS = 200;

  function queryInRoot(root, selector) {
    try {
      const direct = root.querySelector(selector);
      if (direct) {
        return direct;
      }
    } catch {
      return null;
    }

    const elements = root.querySelectorAll("*");
    for (const el of elements) {
      if (el.shadowRoot) {
        const nested = queryInRoot(el.shadowRoot, selector);
        if (nested) {
          return nested;
        }
      }
    }
    return null;
  }

  function findFirstMatching(selectorString) {
    if (!selectorString) {
      return null;
    }
    const selectors = selectorString
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sel of selectors) {
      const found = queryInRoot(document, sel);
      if (found) {
        return found;
      }
    }
    return null;
  }

  function isButtonEnabled(button) {
    if (!button) {
      return false;
    }
    if (button.disabled) {
      return false;
    }
    if (button.getAttribute("aria-disabled") === "true") {
      return false;
    }
    return true;
  }

  function waitFor(finder, timeoutMs) {
    return new Promise((resolve) => {
      const existing = finder();
      if (existing) {
        resolve(existing);
        return;
      }

      const startTime = Date.now();
      let settled = false;

      const finish = (value) => {
        if (settled) {
          return;
        }
        settled = true;
        observer.disconnect();
        clearInterval(intervalId);
        resolve(value);
      };

      const check = () => {
        const found = finder();
        if (found) {
          finish(found);
        } else if (Date.now() - startTime >= timeoutMs) {
          finish(null);
        }
      };

      const observer = new MutationObserver(check);
      observer.observe(document.documentElement, { childList: true, subtree: true });
      const intervalId = setInterval(check, POLL_INTERVAL_MS);
    });
  }

  function fillInputOrTextarea(el, text) {
    el.focus();
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");

    if (descriptor && typeof descriptor.set === "function") {
      descriptor.set.call(el, text);
    } else {
      el.value = text;
    }

    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: text
      })
    );
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fillContentEditable(el, text) {
    el.focus();
    el.classList.remove("ql-blank");

    if (el.classList.contains("ql-editor")) {
      el.textContent = "";
      const p = document.createElement("p");
      p.textContent = text;
      el.appendChild(p);
    } else {
      el.textContent = text;
    }

    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: text
      })
    );
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fillElement(el, text) {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      fillInputOrTextarea(el, text);
      return el;
    }
    if (el.isContentEditable || el.getAttribute("contenteditable") === "true") {
      fillContentEditable(el, text);
      return el;
    }
    const nested = queryInRoot(el, 'input:not([type="hidden"]), textarea, [contenteditable="true"]');
    if (nested) {
      return fillElement(nested, text);
    }
    return null;
  }

  function triggerEnterSubmit(el) {
    el.focus();
    const keyEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    });
    const notCanceled = el.dispatchEvent(keyEvent);
    el.dispatchEvent(
      new KeyboardEvent("keyup", {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        which: 13,
        bubbles: true
      })
    );

    if (notCanceled && el.tagName === "INPUT" && el.form) {
      if (typeof el.form.requestSubmit === "function") {
        el.form.requestSubmit();
      } else {
        el.form.submit();
      }
    }
  }

  async function execute() {
    const targetEl = await waitFor(() => findFirstMatching(payload.selector), MAX_WAIT_MS);
    if (!targetEl) {
      return;
    }

    const filledEl = fillElement(targetEl, payload.text);
    if (!filledEl) {
      return;
    }

    if (payload.submit === "enter") {
      triggerEnterSubmit(filledEl);
    } else if (payload.submit === "click" && payload.submitSelector) {
      const button = await waitFor(() => {
        const btn = findFirstMatching(payload.submitSelector);
        return isButtonEnabled(btn) ? btn : null;
      }, SUBMIT_WAIT_MS);

      if (button) {
        button.click();
      }
    }
  }

  execute().catch((err) => {
    console.error("Custom Context Menu autofill failed:", err);
  });
}

/**
 * Opens a URL in either a normal tab next to sourceTab or in an Incognito window
 * (reusing an existing Incognito window when available).
 */
export async function openUrlInTab(url, sourceTab, incognito = false) {
  if (incognito) {
    const windows = await chrome.windows.getAll({ windowTypes: ["normal"] });
    const existingIncognito = windows.find((win) => win.incognito && typeof win.id === "number");

    if (existingIncognito) {
      const tab = await chrome.tabs.create({
        windowId: existingIncognito.id,
        url,
        active: true
      });
      await chrome.windows.update(existingIncognito.id, { focused: true });
      return tab;
    }

    const createdWindow = await chrome.windows.create({
      url,
      incognito: true,
      focused: true
    });
    return createdWindow?.tabs?.[0] || null;
  }

  const tabOptions = {
    url,
    active: true
  };

  if (sourceTab && typeof sourceTab.index === "number") {
    tabOptions.index = sourceTab.index + 1;
  }

  return chrome.tabs.create(tabOptions);
}

/**
 * Opens the target URL in a new tab (normal or Incognito) and injects the generic autofill engine.
 */
export async function executeAutofillAction(entry, renderedText, sourceTab, incognito = false) {
  const createdTab = await openUrlInTab(entry.url, sourceTab, incognito);
  if (!createdTab || typeof createdTab.id !== "number") {
    return;
  }

  const loaded = await waitForTabComplete(createdTab.id);
  if (!loaded) {
    return;
  }

  await chrome.scripting.executeScript({
    target: { tabId: createdTab.id },
    func: runAutofillInPage,
    args: [
      {
        selector: entry.selector,
        text: renderedText,
        submit: entry.submit,
        submitSelector: entry.submitSelector
      }
    ]
  });
}

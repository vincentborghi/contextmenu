// Content script for gemini.google.com that reads ?q= or ?prompt= from the URL,
// fills the Gemini prompt editor, and submits it automatically.

(function initGeminiUrlPrompt() {
  const EDITOR_SELECTORS = [
    'rich-textarea .ql-editor[contenteditable="true"]',
    'div.ql-editor[contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]'
  ];

  const SEND_BUTTON_SELECTORS = [
    "button.send-button",
    'button[aria-label*="Send" i]',
    'button[aria-label*="Envoyer" i]',
    'button[aria-label*="Submit" i]',
    'button[data-mat-icon-name="send"]'
  ];

  const MAX_WAIT_MS = 15000;
  const POLL_INTERVAL_MS = 200;

  function getPromptFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("q") ?? params.get("prompt");
    if (!raw || !raw.trim()) {
      return null;
    }
    const autoSubmit = params.get("autosubmit") !== "0";
    return {
      text: raw.trim(),
      autoSubmit
    };
  }

  function cleanUrlParams() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("q");
      url.searchParams.delete("prompt");
      url.searchParams.delete("autosubmit");
      window.history.replaceState(null, "", url.toString());
    } catch {
      // Ignore history errors in restricted contexts.
    }
  }

  function findEditor() {
    for (const selector of EDITOR_SELECTORS) {
      const el = document.querySelector(selector);
      if (el) {
        return el;
      }
    }
    return null;
  }

  function findSendButton() {
    for (const selector of SEND_BUTTON_SELECTORS) {
      const btn = document.querySelector(selector);
      if (btn) {
        return btn;
      }
    }
    const icon = document.querySelector('mat-icon[fonticon="send"], mat-icon[data-mat-icon-name="send"]');
    return icon ? icon.closest("button") : null;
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

  function waitForElement(finder, timeoutMs) {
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

  function injectPromptText(editor, text) {
    editor.focus();
    editor.classList.remove("ql-blank");

    // Populate paragraph content compatible with Quill-based rich-textarea.
    editor.textContent = "";
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    editor.appendChild(paragraph);

    // Move caret to the end so Angular/Quill picks up the updated state.
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    editor.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: text
      })
    );
    editor.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function submitPrompt(editor) {
    const enabledButton = await waitForElement(() => {
      const btn = findSendButton();
      return isButtonEnabled(btn) ? btn : null;
    }, 5000);

    if (enabledButton) {
      enabledButton.click();
      return;
    }

    // Fallback: press Enter inside the editor.
    editor.focus();
    editor.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      })
    );
  }

  async function run() {
    const promptConfig = getPromptFromUrl();
    if (!promptConfig) {
      return;
    }

    const editor = await waitForElement(findEditor, MAX_WAIT_MS);
    if (!editor) {
      return;
    }

    // Remove query parameters so refreshing the tab will not re-submit the prompt.
    cleanUrlParams();

    injectPromptText(editor, promptConfig.text);

    if (promptConfig.autoSubmit) {
      await submitPrompt(editor);
    }
  }

  run().catch((err) => {
    console.error("Failed to inject Gemini prompt:", err);
  });
})();

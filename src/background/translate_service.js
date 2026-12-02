// Keyless Google Translate service executed in the background service worker.

const GOOGLE_TRANSLATE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";

async function fetchGoogleTranslation(text, targetLang) {
  const params = new URLSearchParams({
    client: "gtx",
    sl: "auto",
    tl: targetLang,
    dt: "t",
    q: text
  });

  const response = await fetch(GOOGLE_TRANSLATE_ENDPOINT + "?" + params.toString(), {
    method: "GET"
  });

  if (!response.ok) {
    throw new Error("Translation request failed with HTTP " + response.status);
  }

  const data = await response.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("Unexpected response format from translation service.");
  }

  const translatedText = data[0]
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : ""))
    .join("");

  const detectedLang = typeof data[2] === "string" ? data[2] : "auto";

  return {
    translatedText,
    detectedLang,
    targetLang
  };
}

function languagesMatch(detectedLang, targetLang) {
  const a = String(detectedLang ?? "").toLowerCase().split("-")[0];
  const b = String(targetLang ?? "").toLowerCase().split("-")[0];
  return Boolean(a && b && a === b);
}

/**
 * Translates text to targetLang. If useFallback is true and the detected source
 * language already matches targetLang, automatically translates to fallbackLang.
 */
export async function translateText(text, targetLang, fallbackLang, useFallback = true) {
  const cleanedText = String(text ?? "").trim();
  if (!cleanedText) {
    throw new Error("No text to translate.");
  }

  const firstPass = await fetchGoogleTranslation(cleanedText, targetLang || "fr");

  if (
    useFallback &&
    fallbackLang &&
    !languagesMatch(fallbackLang, firstPass.targetLang) &&
    languagesMatch(firstPass.detectedLang, firstPass.targetLang)
  ) {
    return fetchGoogleTranslation(cleanedText, fallbackLang);
  }

  return firstPass;
}

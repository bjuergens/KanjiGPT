const SETTINGS_KEY = "kanjigpt.settings.v1";
const DB_NAME = "kanjigpt-cache";
const STORE_NAME = "kv";
const MAX_LOGS = 100;

export const DEFAULT_SETTINGS = {
  wkToken: "",
  anilistUser: "",
  includeVulgarProverbs: false,
  includeDerogatoryProverbs: false,
};

const logs = [];

function scrub(value) {
  if (!value || typeof value !== "object") return value;
  const out = Array.isArray(value) ? [] : {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = /key|token|auth|secret/i.test(k) ? "[redacted]" : scrub(v);
  }
  return out;
}

export function debugLog(area, message, data) {
  logs.push({
    t: new Date().toISOString(),
    area,
    message,
    ...(data === undefined ? {} : { data: scrub(data) }),
  });
  if (logs.length > MAX_LOGS) logs.shift();
}

export function loadSettings() {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  const parsed = JSON.parse(raw);
  const merged = { ...DEFAULT_SETTINGS };
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    if (typeof parsed[key] === typeof def) merged[key] = parsed[key];
  }
  return merged;
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  debugLog("storage", "Settings saved");
}

export function exportSettingsJson(settings) {
  return JSON.stringify(settings, null, 2);
}

export function importSettingsJson(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid settings JSON");
  }
  const merged = { ...DEFAULT_SETTINGS };
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    if (parsed[key] === undefined) continue;
    if (typeof parsed[key] !== typeof def) {
      throw new Error(`Invalid setting "${key}": expected ${typeof def}`);
    }
    merged[key] = parsed[key];
  }
  saveSettings(merged);
  return merged;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheSet(key, value) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function getDebugReport() {
  const s = loadSettings();
  return JSON.stringify(
    {
      time: new Date().toISOString(),
      userAgent: navigator.userAgent,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      config: {
        hasWkToken: Boolean(s.wkToken),
        anilistUser: s.anilistUser || null,
        includeVulgarProverbs: Boolean(s.includeVulgarProverbs),
        includeDerogatoryProverbs: Boolean(s.includeDerogatoryProverbs),
      },
      logs,
    },
    null,
    2,
  );
}

if (typeof window !== "undefined") {
  window.__debugLog = getDebugReport;
  window.addEventListener("error", (e) => {
    debugLog("error", e.message || "Unhandled error", {
      filename: e.filename,
      line: e.lineno,
    });
  });
  window.addEventListener("unhandledrejection", (e) => {
    debugLog("error", "Unhandled rejection", { reason: String(e.reason) });
  });
}

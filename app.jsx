import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  fetchAniListTitles,
  fetchWaniKaniQueue,
  generateMnemonics,
  saveStudyMaterial,
} from "./api.js";
import {
  cacheGet,
  cacheSet,
  debugLog,
  exportSettingsJson,
  getDebugReport,
  importSettingsJson,
  loadSettings,
  saveSettings,
} from "./storage.js";

const NOTE_LIMIT = 450;
const UPDATE_CHECK_MIN_INTERVAL_MS = 60_000;

function App() {
  const [settings, setSettings] = useState(() => loadSettings());
  const [tab, setTab] = useState("queue");
  const [queue, setQueue] = useState([]);
  const [anilistTitles, setAnilistTitles] = useState([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [options, setOptions] = useState([]);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState(null);
  const [importText, setImportText] = useState("");
  const [openHelp, setOpenHelp] = useState(null);
  const [waitingWorker, setWaitingWorker] = useState(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [reloadingUpdate, setReloadingUpdate] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const swRegRef = useRef(null);
  const acceptedUpdateRef = useRef(false);
  const reloadingRef = useRef(false);
  const lastUpdateCheckRef = useRef(0);

  useEffect(() => {
    Promise.all([cacheGet("wk.queue"), cacheGet("anilist.titles")]).then(
      ([q, titles]) => {
        if (Array.isArray(q)) setQueue(q);
        if (Array.isArray(titles)) setAnilistTitles(titles);
      },
    );

    if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;

    let cancelled = false;
    const trackInstalling = (worker) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (
          !cancelled &&
          worker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          setWaitingWorker(worker);
          setUpdateDismissed(false);
        }
      });
    };

    const onControllerChange = () => {
      if (!acceptedUpdateRef.current || reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );

    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        if (cancelled) return;
        swRegRef.current = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(reg.waiting);
        }
        if (reg.installing) {
          trackInstalling(reg.installing);
        }
        reg.addEventListener("updatefound", () => {
          trackInstalling(reg.installing);
        });
      })
      .catch((err) => {
        debugLog("sw", "Registration failed", { error: String(err) });
      });

    const maybeCheckForUpdate = () => {
      const reg = swRegRef.current;
      if (!reg || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastUpdateCheckRef.current < UPDATE_CHECK_MIN_INTERVAL_MS) {
        return;
      }
      lastUpdateCheckRef.current = now;
      reg.update().catch(() => {});
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        maybeCheckForUpdate();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", maybeCheckForUpdate);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", maybeCheckForUpdate);
    };
  }, []);

  const selectedItem = useMemo(
    () => queue.find((item) => item.id === selectedId) || null,
    [queue, selectedId],
  );

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queue.filter((item) => {
      if (filter === "mistakes" && !item.isMistake) return false;
      if (filter === "kanji" && item.type !== "kanji") return false;
      if (filter === "vocab" && item.type === "kanji") return false;
      if (!q) return true;
      return (
        item.characters.toLowerCase().includes(q) ||
        item.meanings.some((m) => m.toLowerCase().includes(q)) ||
        item.readings.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [queue, filter, search]);

  function updateSetting(key, value) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  }

  function handleReloadUpdate() {
    acceptedUpdateRef.current = true;
    setReloadingUpdate(true);
    const waiting = swRegRef.current?.waiting || waitingWorker;
    if (waiting && waiting.state === "installed") {
      waiting.postMessage({ type: "SKIP_WAITING" });
    } else if (!reloadingRef.current) {
      reloadingRef.current = true;
      window.location.reload();
    }
  }

  async function handleCheckForUpdates() {
    const reg = swRegRef.current;
    if (!reg) {
      setStatus({
        kind: "ok",
        text: "Update checks are available in production builds.",
      });
      return;
    }
    setCheckingUpdate(true);
    setStatus(null);
    try {
      await reg.update();
      if (reg.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(reg.waiting);
        setUpdateDismissed(false);
      } else if (!reg.installing) {
        setStatus({ kind: "ok", text: "You're on the latest version." });
      }
    } catch (err) {
      debugLog("sw", "Update check failed", { error: String(err) });
      setStatus({ kind: "error", text: "Could not check for updates." });
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleSyncWaniKani() {
    if (!settings.wkToken.trim()) {
      setStatus({
        kind: "error",
        text: "Add your WaniKani API token in Settings first.",
      });
      setTab("settings");
      return;
    }
    setBusy("sync-wk");
    setStatus(null);
    try {
      const items = await fetchWaniKaniQueue(settings.wkToken.trim());
      setQueue(items);
      await cacheSet("wk.queue", items);
      setStatus({ kind: "ok", text: `Synced ${items.length} WaniKani items.` });
    } catch (err) {
      debugLog("ui", "WK sync failed", { error: String(err) });
      setStatus({ kind: "error", text: err.message });
    } finally {
      setBusy("");
    }
  }

  async function handleSyncAniList() {
    if (!settings.anilistUser.trim()) {
      setStatus({ kind: "error", text: "Enter an AniList username first." });
      return;
    }
    setBusy("sync-al");
    setStatus(null);
    try {
      const titles = await fetchAniListTitles(settings.anilistUser.trim());
      setAnilistTitles(titles);
      await cacheSet("anilist.titles", titles);
      setStatus({
        kind: "ok",
        text: `Synced ${titles.length} AniList titles.`,
      });
    } catch (err) {
      debugLog("ui", "AniList sync failed", { error: String(err) });
      setStatus({ kind: "error", text: err.message });
    } finally {
      setBusy("");
    }
  }

  function openItem(item) {
    setSelectedId(item.id);
    setOptions([]);
    setStatus(null);
    setTab("picker");
  }

  async function handleGenerate() {
    if (!selectedItem) return;
    if (!settings.llmApiKey.trim()) {
      setStatus({
        kind: "error",
        text: "Add your LLM API key in Settings first.",
      });
      setTab("settings");
      return;
    }
    setBusy("generate");
    setStatus(null);
    try {
      const generated = await generateMnemonics({
        baseUrl: settings.llmBaseUrl.trim(),
        apiKey: settings.llmApiKey.trim(),
        model: settings.llmModel.trim(),
        item: selectedItem,
        anilistTitles,
        personalContext: settings.personalContext.trim(),
      });
      setOptions(generated);
    } catch (err) {
      debugLog("ui", "Generation failed", { error: String(err) });
      setStatus({ kind: "error", text: err.message });
    } finally {
      setBusy("");
    }
  }

  function editOption(id, field, value) {
    setOptions((prev) =>
      prev.map((opt) => (opt.id === id ? { ...opt, [field]: value } : opt)),
    );
  }

  async function handleSaveOption(opt) {
    if (!selectedItem) return;
    setBusy(`save-${opt.id}`);
    setStatus(null);
    try {
      const saved = await saveStudyMaterial(
        settings.wkToken.trim(),
        selectedItem.id,
        selectedItem.studyMaterial?.id || null,
        {
          meaningNote: opt.meaningNote.trim(),
          readingNote: opt.readingNote.trim(),
        },
      );
      const nextQueue = queue.map((item) =>
        item.id === selectedItem.id ? { ...item, studyMaterial: saved } : item,
      );
      setQueue(nextQueue);
      await cacheSet("wk.queue", nextQueue);
      setStatus({
        kind: "ok",
        text: `Saved mnemonic for ${selectedItem.characters} to WaniKani.`,
      });
    } catch (err) {
      debugLog("ui", "Save failed", { error: String(err) });
      setStatus({ kind: "error", text: err.message });
    } finally {
      setBusy("");
    }
  }

  async function handleCopyDebugLog() {
    const report = getDebugReport();
    try {
      await navigator.clipboard.writeText(report);
      setStatus({
        kind: "ok",
        text: "Copied redacted debug log to clipboard.",
      });
    } catch {
      setImportText(report);
      setStatus({
        kind: "ok",
        text: "Clipboard unavailable — debug log placed in the box below.",
      });
    }
  }

  function handleExportSettings() {
    setImportText(exportSettingsJson(settings));
    setStatus({ kind: "ok", text: "Exported settings JSON below." });
  }

  function handleImportSettings() {
    try {
      const next = importSettingsJson(importText);
      setSettings(next);
      setStatus({ kind: "ok", text: "Imported settings." });
    } catch (err) {
      setStatus({ kind: "error", text: err.message });
    }
  }

  return (
    <main class="shell">
      <header class="topbar">
        <h1 class="brand">KanjiGPT</h1>
        <nav class="nav" aria-label="Primary">
          <button
            type="button"
            class={tab !== "settings" ? "active" : ""}
            onClick={() => setTab("queue")}
          >
            Queue ({queue.length})
          </button>
          <button
            type="button"
            class={tab === "settings" ? "active" : ""}
            onClick={() => setTab("settings")}
          >
            Settings
          </button>
        </nav>
      </header>

      {waitingWorker && !updateDismissed && (
        <section class="update-banner" aria-label="App update">
          <span>
            Update available. Reload to apply (settings &amp; caches are kept).
          </span>
          <div class="row">
            <button
              type="button"
              class="primary"
              disabled={reloadingUpdate}
              onClick={handleReloadUpdate}
            >
              {reloadingUpdate ? "Reloading..." : "Reload"}
            </button>
            <button
              type="button"
              disabled={reloadingUpdate}
              onClick={() => setUpdateDismissed(true)}
            >
              Later
            </button>
          </div>
        </section>
      )}

      {status && (
        <div class={`banner ${status.kind}`} role="status">
          {status.text}
        </div>
      )}

      {tab === "settings" && (
        <section class="card stack" aria-label="Settings">
          <div class="field">
            <div class="label-row">
              <label for="wk-token">WaniKani API v2 Token</label>
              <button
                type="button"
                class={`info-btn ${openHelp === "wk" ? "active" : ""}`}
                aria-label="How to create a WaniKani token"
                aria-expanded={openHelp === "wk"}
                onClick={() => setOpenHelp(openHelp === "wk" ? null : "wk")}
              >
                i
              </button>
            </div>
            {openHelp === "wk" && (
              <div class="help-box">
                <ol>
                  <li>
                    Open{" "}
                    <a
                      href="https://www.wanikani.com/settings/personal_access_tokens"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WaniKani Personal Access Tokens
                    </a>
                    .
                  </li>
                  <li>
                    Click <strong>Generate a new token</strong> and name it
                    (e.g. <code>KanjiGPT</code>).
                  </li>
                  <li>
                    Check only <code>study_materials:create</code> and{" "}
                    <code>study_materials:update</code> (read access is on by
                    default).
                  </li>
                  <li>
                    Click <strong>Generate token</strong> and paste it below.
                  </li>
                </ol>
              </div>
            )}
            <input
              id="wk-token"
              type="password"
              autocomplete="off"
              placeholder="Paste personal access token"
              value={settings.wkToken}
              onInput={(e) => updateSetting("wkToken", e.currentTarget.value)}
            />
          </div>

          <div class="field">
            <label for="llm-base-url">LLM Base URL (OpenAI-compatible)</label>
            <input
              id="llm-base-url"
              type="url"
              value={settings.llmBaseUrl}
              onInput={(e) =>
                updateSetting("llmBaseUrl", e.currentTarget.value)
              }
            />
          </div>

          <div class="field">
            <div class="label-row">
              <label for="llm-key">LLM API Key</label>
              <button
                type="button"
                class={`info-btn ${openHelp === "llm" ? "active" : ""}`}
                aria-label="How to create an LLM API key"
                aria-expanded={openHelp === "llm"}
                onClick={() => setOpenHelp(openHelp === "llm" ? null : "llm")}
              >
                i
              </button>
            </div>
            {openHelp === "llm" && (
              <div class="help-box">
                <ol>
                  <li>
                    Open{" "}
                    <a
                      href="https://openrouter.ai/settings/keys"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      OpenRouter Keys
                    </a>{" "}
                    and click <strong>Create API Key</strong> (optionally set a
                    credit limit).
                  </li>
                  <li>
                    Copy the <code>sk-or-...</code> key and paste it below.
                  </li>
                  <li>
                    Using another provider? Update <strong>LLM Base URL</strong>{" "}
                    &amp; <strong>Model</strong> (e.g.{" "}
                    <a
                      href="https://platform.openai.com/api-keys"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      OpenAI
                    </a>{" "}
                    or{" "}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Google AI Studio
                    </a>
                    ).
                  </li>
                </ol>
              </div>
            )}
            <input
              id="llm-key"
              type="password"
              autocomplete="off"
              placeholder="sk-or-..."
              value={settings.llmApiKey}
              onInput={(e) => updateSetting("llmApiKey", e.currentTarget.value)}
            />
          </div>

          <div class="field">
            <label for="llm-model">LLM Model</label>
            <input
              id="llm-model"
              type="text"
              value={settings.llmModel}
              onInput={(e) => updateSetting("llmModel", e.currentTarget.value)}
            />
          </div>

          <div class="field">
            <label for="anilist-user">AniList Username (public profile)</label>
            <div class="row">
              <input
                id="anilist-user"
                type="text"
                placeholder="Optional username"
                value={settings.anilistUser}
                onInput={(e) =>
                  updateSetting("anilistUser", e.currentTarget.value)
                }
              />
              <button
                type="button"
                disabled={busy === "sync-al"}
                onClick={handleSyncAniList}
              >
                {busy === "sync-al"
                  ? "Syncing..."
                  : `Sync AniList (${anilistTitles.length})`}
              </button>
            </div>
          </div>

          <div class="field">
            <label for="personal-context">Personal Context</label>
            <textarea
              id="personal-context"
              placeholder="e.g. Lived in Bern, love sci-fi and hiking..."
              value={settings.personalContext}
              onInput={(e) =>
                updateSetting("personalContext", e.currentTarget.value)
              }
            />
          </div>

          <div class="row">
            <button type="button" onClick={handleExportSettings}>
              Export JSON
            </button>
            <button type="button" onClick={handleImportSettings}>
              Import JSON
            </button>
            <button type="button" onClick={handleCopyDebugLog}>
              Copy Debug Log
            </button>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckForUpdates}
            >
              {checkingUpdate ? "Checking..." : "Check for Updates"}
            </button>
          </div>

          <div class="field">
            <label for="settings-json">Settings Backup / Debug Output</label>
            <textarea
              id="settings-json"
              placeholder="Exported JSON or paste backup JSON here to import"
              value={importText}
              onInput={(e) => setImportText(e.currentTarget.value)}
            />
          </div>
        </section>
      )}

      {tab === "queue" && (
        <section class="stack" aria-label="Queue">
          <div class="card stack">
            <div class="spread">
              <div class="row">
                {[
                  ["all", "All"],
                  ["mistakes", "Mistakes"],
                  ["kanji", "Kanji"],
                  ["vocab", "Vocab"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    class={filter === id ? "active" : ""}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                class="primary"
                disabled={busy === "sync-wk"}
                onClick={handleSyncWaniKani}
              >
                {busy === "sync-wk" ? "Syncing..." : "Sync WaniKani"}
              </button>
            </div>
            <input
              type="search"
              aria-label="Filter items"
              placeholder="Search kanji, meaning, or reading..."
              value={search}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
          </div>

          {filteredQueue.length === 0 ? (
            <p class="muted">
              No items yet. Configure your WaniKani token and tap Sync WaniKani.
            </p>
          ) : (
            filteredQueue.map((item) => (
              <article key={item.id} class="card spread">
                <div class="stack">
                  <div class="row">
                    <span class="jp">{item.characters}</span>
                    <span
                      class={`badge ${item.type === "kanji" ? "kanji" : "vocab"}`}
                    >
                      {item.type}
                    </span>
                    {item.isMistake && (
                      <span class="badge mistake">
                        {item.percentageCorrect}%
                      </span>
                    )}
                    {(item.studyMaterial?.meaningNote ||
                      item.studyMaterial?.readingNote) && (
                      <span class="badge saved">has note</span>
                    )}
                  </div>
                  <div>{item.meanings.join(", ")}</div>
                  {item.readings.length > 0 && (
                    <div class="muted">{item.readings.join("・")}</div>
                  )}
                </div>
                <button type="button" onClick={() => openItem(item)}>
                  Generate
                </button>
              </article>
            ))
          )}
        </section>
      )}

      {tab === "picker" && selectedItem && (
        <section class="stack" aria-label="Mnemonic Picker">
          <div class="card stack">
            <div class="spread">
              <button type="button" onClick={() => setTab("queue")}>
                Back to Queue
              </button>
              <button
                type="button"
                class="primary"
                disabled={busy === "generate"}
                onClick={handleGenerate}
              >
                {busy === "generate" ? "Generating..." : "Generate Options"}
              </button>
            </div>
            <div class="row">
              <span class="jp">{selectedItem.characters}</span>
              <span class="muted">{selectedItem.meanings.join(", ")}</span>
            </div>
            {selectedItem.readings.length > 0 && (
              <div class="muted">
                Readings: {selectedItem.readings.join("・")}
              </div>
            )}
            {selectedItem.components.length > 0 && (
              <div class="muted">
                Components:{" "}
                {selectedItem.components
                  .map((c) => `${c.characters} (${c.meaning})`)
                  .join(", ")}
              </div>
            )}
            {selectedItem.studyMaterial && (
              <div class="muted">
                Current WK note:{" "}
                {selectedItem.studyMaterial.meaningNote || "(none)"}
              </div>
            )}
          </div>

          {options.map((opt) => (
            <article key={opt.id} class="card stack">
              <div class="spread">
                <strong>{opt.title}</strong>
                <span class="badge">{opt.source}</span>
              </div>
              <div class="field">
                <label for={`meaning-${opt.id}`}>Meaning Note</label>
                <textarea
                  id={`meaning-${opt.id}`}
                  value={opt.meaningNote}
                  onInput={(e) =>
                    editOption(opt.id, "meaningNote", e.currentTarget.value)
                  }
                />
                <div
                  class={`counter ${opt.meaningNote.length > NOTE_LIMIT ? "over" : ""}`}
                >
                  {opt.meaningNote.length} / {NOTE_LIMIT}
                </div>
              </div>
              <div class="field">
                <label for={`reading-${opt.id}`}>Reading Note</label>
                <textarea
                  id={`reading-${opt.id}`}
                  value={opt.readingNote}
                  onInput={(e) =>
                    editOption(opt.id, "readingNote", e.currentTarget.value)
                  }
                />
                <div
                  class={`counter ${opt.readingNote.length > NOTE_LIMIT ? "over" : ""}`}
                >
                  {opt.readingNote.length} / {NOTE_LIMIT}
                </div>
              </div>
              <button
                type="button"
                class="primary"
                disabled={busy === `save-${opt.id}`}
                onClick={() => handleSaveOption(opt)}
              >
                {busy === `save-${opt.id}` ? "Saving..." : "Save to WaniKani"}
              </button>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}

render(<App />, document.getElementById("app"));

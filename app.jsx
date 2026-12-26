import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  fetchAniListMediaList,
  fetchWaniKaniQueue,
  NOTE_LIMIT,
  saveStudyMaterial,
  syncMediaBatch,
} from "./api.js";
import {
  formatProverbSnippet,
  loadProverbs,
  matchProverbs,
  PROVERB_KIND_META,
  PROVERB_SORTS,
} from "./proverbs.js";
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

const UPDATE_CHECK_MIN_INTERVAL_MS = 60_000;
const PROVERB_GROUP_LIMIT = 8;

const ROLE = {
  MAIN: [3, "Main", "upcoming"],
  SUPPORTING: [2, "Supporting", "vocab"],
  BACKGROUND: [1, "Background", "media-type"],
};
const MATCH_SORTS = [
  ["smart", "Smart"],
  ["score", "Score"],
  ["length", "Short"],
  ["role", "Role"],
  ["favourites", "Favs"],
  ["recent", "Recent"],
];
const compactNumber = new Intl.NumberFormat("en", { notation: "compact" });

function formatMatchSnippet(kind, e) {
  if (kind === "proverb") return formatProverbSnippet(e);
  if (kind === "show") {
    const p = e.native || e.romaji;
    const s = e.english || (e.native ? e.romaji : "");
    return s && s !== p ? `${p} (${s})` : p;
  }
  if (kind === "character") {
    const name =
      e.full && e.native ? `${e.full} (${e.native})` : e.full || e.native;
    return e.showTitle ? `${name} — ${e.showTitle}` : name;
  }
  if (kind === "episode") {
    const t = e.titleJapanese || e.title;
    return `${e.showTitle} Ep ${e.number}: ${t}${e.title && e.titleJapanese ? ` (${e.title})` : ""}`;
  }
  throw new Error(`Unknown match kind: ${kind}`);
}

function sortMatchList(items, sortKey, { scoreScale, maxRecent }) {
  const roleWeight = (r) => ROLE[r]?.[0] ?? 0;
  const smart = (x) =>
    (x.score / scoreScale) * 40 +
    (x.role === "MAIN" ? 30 : x.role === "SUPPORTING" ? 15 : 0) +
    (x.favourites ? Math.min(15, Math.log10(x.favourites + 1) * 5) : 0) +
    Math.max(0, 20 - Math.max(0, x.nameLen - 2) * 2) +
    (maxRecent > 0 ? (x.recentAt / maxRecent) * 5 : 0);

  const cmp = {
    score: (a, b) => b.score - a.score || a.nameLen - b.nameLen,
    length: (a, b) => a.nameLen - b.nameLen || b.score - a.score,
    role: (a, b) =>
      roleWeight(b.role) - roleWeight(a.role) ||
      b.favourites - a.favourites ||
      b.score - a.score,
    favourites: (a, b) => b.favourites - a.favourites || b.score - a.score,
    recent: (a, b) => b.recentAt - a.recentAt || b.score - a.score,
    smart: (a, b) => smart(b) - smart(a) || a.nameLen - b.nameLen,
  }[sortKey];
  if (!cmp) throw new Error(`Unknown match sort key: ${sortKey}`);
  return [...items].sort(cmp);
}

function MatchRow({ label, sub, badges, onInsert }) {
  return (
    <li class="match-row">
      <div class="match-main">
        <div class="row match-title-row">
          <span class="match-native">{label}</span>
          {badges.map(([cls, text]) => (
            <span key={`${cls}-${text}`} class={`badge ${cls}`}>
              {text}
            </span>
          ))}
        </div>
        <span class="match-sub">{sub}</span>
      </div>
      <div class="match-actions">
        <button
          type="button"
          class="chip-btn"
          title="Insert into Meaning note"
          aria-label={`Insert ${label} into meaning note`}
          onClick={() => onInsert("meaning")}
        >
          +M
        </button>
        <button
          type="button"
          class="chip-btn"
          title="Insert into Reading note"
          aria-label={`Insert ${label} into reading note`}
          onClick={() => onInsert("reading")}
        >
          +R
        </button>
      </div>
    </li>
  );
}

function MatchGroup({
  heading,
  rows,
  emptyText,
  onInsert,
  limit = Infinity,
  expanded = false,
  onToggleExpand,
}) {
  const visible = expanded ? rows : rows.slice(0, limit);
  return (
    <div class="matches-group">
      <h3 class="matches-heading">
        {heading} ({rows.length})
      </h3>
      {rows.length === 0 ? (
        <p class="muted empty-note">{emptyText}</p>
      ) : (
        <>
          <ul class="match-list">
            {visible.map((r) => (
              <MatchRow
                key={r.key}
                label={r.label}
                sub={r.sub}
                badges={r.badges}
                onInsert={(target) => onInsert(target, r.item)}
              />
            ))}
          </ul>
          {rows.length > limit && (
            <div class="row">
              <button type="button" class="pill-btn" onClick={onToggleExpand}>
                {expanded ? "Show less" : `Show ${rows.length - limit} more`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function App() {
  const [settings, setSettings] = useState(() => loadSettings());
  const [tab, setTab] = useState("queue");
  const [queue, setQueue] = useState([]);
  const [mediaList, setMediaList] = useState([]);
  const [proverbs, setProverbs] = useState([]);
  const [proverbsError, setProverbsError] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [refTab, setRefTab] = useState("media");
  const [matchSort, setMatchSort] = useState("smart");
  const [proverbSort, setProverbSort] = useState("smart");
  const [expandedProverbGroups, setExpandedProverbGroups] = useState({});
  const [draftMeaning, setDraftMeaning] = useState("");
  const [draftReading, setDraftReading] = useState("");
  const [busy, setBusy] = useState("");
  const [toasts, setToasts] = useState([]);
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
  const toastIdRef = useRef(0);

  function dismissToast(id) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  function setStatus(status) {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, ...status }]);
    setTimeout(() => dismissToast(id), status.kind === "ok" ? 4000 : 8000);
  }

  useEffect(() => {
    Promise.all([cacheGet("wk.queue"), cacheGet("anilist.media")]).then(
      ([q, m]) => {
        if (Array.isArray(q)) setQueue(q);
        if (Array.isArray(m)) setMediaList(m);
      },
    );

    loadProverbs()
      .then((entries) => setProverbs(entries))
      .catch((err) => {
        debugLog("proverbs", "Load failed", { error: String(err) });
        setProverbsError(err.message);
        setStatus({
          kind: "error",
          text: `Proverbs failed to load: ${err.message}`,
        });
      });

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
      reg.update().catch((err) => {
        debugLog("sw", "Background update check failed", {
          error: String(err),
        });
      });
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

  const syncedMediaCount = useMemo(
    () => mediaList.filter((m) => m.syncedAt && !m.stale).length,
    [mediaList],
  );

  const hasSyncedDetails = useMemo(
    () => mediaList.some((m) => Boolean(m.syncedAt)),
    [mediaList],
  );

  const mediaMatches = useMemo(() => {
    const chars = selectedItem?.characters?.trim();
    if (!chars) return { shows: [], characters: [], episodes: [] };
    const shows = [];
    const characters = [];
    const episodes = [];
    let maxScore = 0;
    let maxRecent = 0;
    for (const m of mediaList) {
      const score = Number(m.score) || 0;
      const recentAt = Number(m.recentAt) || 0;
      if (score > maxScore) maxScore = score;
      if (recentAt > maxRecent) maxRecent = recentAt;
      const native = m.title?.native || "";
      const romaji = m.title?.romaji || "";
      const english = m.title?.english || "";
      const showTitle = english || romaji || native;
      const mediaType = m.type || "";
      if (native.includes(chars)) {
        shows.push({
          mediaId: m.id,
          native,
          romaji,
          english,
          score,
          mediaType,
          recentAt,
          nameLen: (native || romaji).length,
        });
      }
      for (const ch of m.characters || []) {
        if (ch.native?.includes(chars)) {
          characters.push({
            mediaId: m.id,
            native: ch.native,
            full: ch.full || "",
            role: ch.role || "",
            favourites: Number(ch.favourites) || 0,
            score,
            recentAt,
            showTitle,
            nameLen: (ch.native || ch.full || "").length,
          });
        }
      }
      for (const ep of m.episodesList || []) {
        if (ep.titleJapanese?.includes(chars)) {
          episodes.push({
            mediaId: m.id,
            number: ep.number,
            titleJapanese: ep.titleJapanese,
            titleRomanji: ep.titleRomanji || "",
            title: ep.title || "",
            score,
            recentAt,
            showTitle,
            nameLen: (ep.titleJapanese || ep.title || "").length,
          });
        }
      }
    }
    const scoreScale = maxScore > 10 ? 100 : maxScore > 5 ? 10 : 5;
    const ctx = { scoreScale, maxRecent };
    return {
      shows: sortMatchList(shows, matchSort, ctx),
      characters: sortMatchList(characters, matchSort, ctx),
      episodes: sortMatchList(episodes, matchSort, ctx),
    };
  }, [selectedItem, mediaList, matchSort]);

  const mediaTotal =
    mediaMatches.shows.length +
    mediaMatches.characters.length +
    mediaMatches.episodes.length;

  const proverbMatches = useMemo(
    () =>
      matchProverbs(proverbs, selectedItem, {
        includeVulgar: settings.includeVulgarProverbs,
        includeDerogatory: settings.includeDerogatoryProverbs,
        sortKey: proverbSort,
      }),
    [
      proverbs,
      selectedItem,
      settings.includeVulgarProverbs,
      settings.includeDerogatoryProverbs,
      proverbSort,
    ],
  );

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queue.filter((item) => {
      if (filter === "mistakes" && !item.isMistake) return false;
      if (filter === "upcoming" && !item.isUpcoming) return false;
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
    if (!import.meta.env.PROD) {
      setStatus({
        kind: "ok",
        text: "Update checks are available in production builds.",
      });
      return;
    }
    const reg = swRegRef.current;
    if (!reg) {
      setStatus({
        kind: "error",
        text: "Service worker unavailable — cannot check for updates.",
      });
      return;
    }
    setCheckingUpdate(true);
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
    try {
      const list = await fetchAniListMediaList(
        settings.anilistUser.trim(),
        mediaList,
      );
      setMediaList(list);
      await cacheSet("anilist.media", list);
      setStatus({
        kind: "ok",
        text: `Synced ${list.length} AniList shows.`,
      });
    } catch (err) {
      debugLog("ui", "AniList sync failed", { error: String(err) });
      setStatus({ kind: "error", text: err.message });
    } finally {
      setBusy("");
    }
  }

  async function handleSyncMediaBatch() {
    if (mediaList.length === 0) {
      setStatus({ kind: "error", text: "Sync your AniList list first." });
      return;
    }
    setBusy("sync-al-batch");
    try {
      const { mediaList: nextList, syncedCount } =
        await syncMediaBatch(mediaList);
      if (syncedCount === 0) {
        setStatus({
          kind: "ok",
          text: "All shows are already synced. Use Reset Sync to re-sync from the top.",
        });
        return;
      }
      setMediaList(nextList);
      await cacheSet("anilist.media", nextList);
      setStatus({
        kind: "ok",
        text: `Synced characters & episodes for ${syncedCount} shows.`,
      });
    } catch (err) {
      debugLog("ui", "AniList batch sync failed", { error: String(err) });
      setStatus({ kind: "error", text: `Sync failed: ${err.message}` });
    } finally {
      setBusy("");
    }
  }

  async function handleResetMediaSync() {
    if (mediaList.length === 0) return;
    const nextList = mediaList.map((m) => ({ ...m, stale: true }));
    setMediaList(nextList);
    await cacheSet("anilist.media", nextList);
    setStatus({
      kind: "ok",
      text: "Marked all shows stale. Next batch will start from your top 10.",
    });
  }

  function openItem(item) {
    setSelectedId(item.id);
    setDraftMeaning(item.studyMaterial?.meaningNote || "");
    setDraftReading(item.studyMaterial?.readingNote || "");
    setExpandedProverbGroups({});
    setTab("picker");
  }

  function handleInsertMatch(target, kind, entry) {
    const snippet = formatMatchSnippet(kind, entry);
    const setDraft = target === "meaning" ? setDraftMeaning : setDraftReading;
    setDraft((prev) => (prev.trim() ? `${prev.trim()}\n${snippet}` : snippet));
    setStatus({ kind: "ok", text: `Added to ${target} note draft.` });
  }

  async function handleSaveDrafts() {
    if (!selectedItem) return;
    const savedMeaning = (selectedItem.studyMaterial?.meaningNote || "").trim();
    const savedReading = (selectedItem.studyMaterial?.readingNote || "").trim();
    const nextMeaning = draftMeaning.trim();
    const nextReading = draftReading.trim();
    const fields = {};
    if (nextMeaning !== savedMeaning) fields.meaningNote = nextMeaning;
    if (nextReading !== savedReading) fields.readingNote = nextReading;
    if (fields.meaningNote === undefined && fields.readingNote === undefined) {
      return;
    }
    const label =
      fields.meaningNote !== undefined && fields.readingNote !== undefined
        ? "notes"
        : fields.meaningNote !== undefined
          ? "meaning note"
          : "reading note";
    setBusy("save-draft");
    try {
      const saved = await saveStudyMaterial(
        settings.wkToken.trim(),
        selectedItem.id,
        selectedItem.studyMaterial?.id ?? null,
        fields,
      );
      const nextQueue = queue.map((item) =>
        item.id === selectedItem.id ? { ...item, studyMaterial: saved } : item,
      );
      setQueue(nextQueue);
      if (fields.meaningNote !== undefined) setDraftMeaning(saved.meaningNote);
      if (fields.readingNote !== undefined) setDraftReading(saved.readingNote);
      await cacheSet("wk.queue", nextQueue);
      setStatus({
        kind: "ok",
        text: `Saved ${label} for ${selectedItem.characters} to WaniKani.`,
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

  const draftDirty =
    Boolean(selectedItem) &&
    (draftMeaning.trim() !==
      (selectedItem.studyMaterial?.meaningNote || "").trim() ||
      draftReading.trim() !==
        (selectedItem.studyMaterial?.readingNote || "").trim());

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

      <div class="toasts">
        {toasts.map((t) => (
          <div
            key={t.id}
            class={`toast ${t.kind}`}
            role={t.kind === "error" ? "alert" : "status"}
          >
            <span>{t.text}</span>
            <button
              type="button"
              class="toast-close"
              aria-label="Dismiss"
              onClick={() => dismissToast(t.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>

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
                disabled={busy === "sync-al" || busy === "sync-al-batch"}
                onClick={handleSyncAniList}
              >
                {busy === "sync-al"
                  ? "Syncing..."
                  : `Sync AniList List (${mediaList.length})`}
              </button>
            </div>
            {mediaList.length > 0 && (
              <div class="row">
                <button
                  type="button"
                  disabled={
                    busy === "sync-al" ||
                    busy === "sync-al-batch" ||
                    syncedMediaCount >= mediaList.length
                  }
                  onClick={handleSyncMediaBatch}
                >
                  {busy === "sync-al-batch"
                    ? "Syncing 10..."
                    : "Sync Next 10 Shows"}
                </button>
                <button
                  type="button"
                  class="secondary"
                  disabled={busy === "sync-al" || busy === "sync-al-batch"}
                  onClick={handleResetMediaSync}
                >
                  Reset Sync
                </button>
                <span class="muted">
                  Synced {syncedMediaCount} / {mediaList.length}
                </span>
              </div>
            )}
          </div>

          <div class="field">
            <span>Proverbs &amp; Idioms ({proverbs.length} bundled)</span>
            <label class="check-row">
              <input
                type="checkbox"
                checked={Boolean(settings.includeVulgarProverbs)}
                onChange={(e) =>
                  updateSetting(
                    "includeVulgarProverbs",
                    e.currentTarget.checked,
                  )
                }
              />
              <span>Include vulgar expressions (opt-in)</span>
            </label>
            <label class="check-row">
              <input
                type="checkbox"
                checked={Boolean(settings.includeDerogatoryProverbs)}
                onChange={(e) =>
                  updateSetting(
                    "includeDerogatoryProverbs",
                    e.currentTarget.checked,
                  )
                }
              />
              <span>Include derogatory expressions (opt-in)</span>
            </label>
            <span class="muted">
              Dictionary entries from{" "}
              <a
                href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project"
                target="_blank"
                rel="noopener noreferrer"
              >
                JMdict (EDRDG)
              </a>
              , ranked with{" "}
              <a
                href="https://jiten.moe/frequency-dictionaries"
                target="_blank"
                rel="noopener noreferrer"
              >
                Jiten
              </a>{" "}
              (
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noopener noreferrer"
              >
                CC BY-SA 4.0
              </a>
              ).
            </span>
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
                  ["upcoming", "Upcoming"],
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
                    {item.isUpcoming && (
                      <span class="badge upcoming">
                        Lv {item.level} · upcoming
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
                  Open
                </button>
              </article>
            ))
          )}
        </section>
      )}

      {tab === "picker" && selectedItem && (
        <section class="stack" aria-label="Mnemonic Picker">
          <div class="card stack">
            <div class="row">
              <button type="button" onClick={() => setTab("queue")}>
                Back to Queue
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

            <div class="notes-editor stack">
              <div class="notes-grid">
                {[
                  [
                    "wk-meaning-note",
                    "WK Meaning Note",
                    draftMeaning,
                    setDraftMeaning,
                  ],
                  [
                    "wk-reading-note",
                    "WK Reading Note",
                    draftReading,
                    setDraftReading,
                  ],
                ].map(([id, label, val, setter]) => (
                  <div key={id} class="field">
                    <label for={id}>{label}</label>
                    <textarea
                      id={id}
                      class="note-draft"
                      placeholder={`Add or insert a ${label.slice(3).toLowerCase()}...`}
                      value={val}
                      onInput={(e) => setter(e.currentTarget.value)}
                    />
                    <div
                      class={`counter ${val.length > NOTE_LIMIT ? "over" : ""}`}
                    >
                      {val.length} / {NOTE_LIMIT}
                    </div>
                  </div>
                ))}
              </div>
              <div class="spread">
                <span class="muted">
                  {draftDirty
                    ? "Unsaved changes"
                    : "Tap +M / +R below to insert a match."}
                </span>
                <button
                  type="button"
                  class={draftDirty ? "primary" : ""}
                  disabled={!draftDirty || busy === "save-draft"}
                  onClick={handleSaveDrafts}
                >
                  {busy === "save-draft" ? "Saving..." : "Save Notes"}
                </button>
              </div>
            </div>
          </div>

          <section class="card stack" aria-label="References">
            <div class="spread">
              <div
                class="row ref-tabs"
                role="tablist"
                aria-label="Reference source"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={refTab === "media"}
                  class={refTab === "media" ? "active" : ""}
                  onClick={() => setRefTab("media")}
                >
                  Media ({mediaTotal})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={refTab === "proverbs"}
                  class={refTab === "proverbs" ? "active" : ""}
                  onClick={() => setRefTab("proverbs")}
                >
                  Proverbs ({proverbMatches.total})
                </button>
              </div>
              <fieldset class="sort-pills" aria-label="Sort matches">
                {(refTab === "media" ? MATCH_SORTS : PROVERB_SORTS).map(
                  ([key, label]) => {
                    const active =
                      (refTab === "media" ? matchSort : proverbSort) === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        class={`pill-btn ${active ? "active" : ""}`}
                        aria-pressed={active}
                        onClick={() =>
                          refTab === "media"
                            ? setMatchSort(key)
                            : setProverbSort(key)
                        }
                      >
                        {label}
                      </button>
                    );
                  },
                )}
              </fieldset>
            </div>

            {refTab === "media" && (
              <>
                {!hasSyncedDetails && (
                  <p class="muted empty-note">
                    Use &quot;Sync Next 10 Shows&quot; in Settings to load
                    character names and Japanese episode titles.
                  </p>
                )}

                {[
                  [
                    "Shows",
                    "show",
                    mediaMatches.shows.map((m) => ({
                      key: `show-${m.mediaId}`,
                      item: m,
                      label: m.native || m.romaji,
                      sub: [m.romaji, m.english].filter(Boolean).join(" — "),
                      badges: [
                        m.mediaType && [
                          "media-type",
                          m.mediaType === "MANGA" ? "Manga" : "Anime",
                        ],
                        m.score > 0 && ["score", `★ ${m.score}`],
                      ].filter(Boolean),
                    })),
                  ],
                  [
                    "Characters",
                    "character",
                    mediaMatches.characters.map((c, i) => ({
                      key: `char-${c.mediaId}-${i}`,
                      item: c,
                      label: c.native || c.full,
                      sub: [c.full, c.showTitle].filter(Boolean).join(" — "),
                      badges: [
                        ROLE[c.role] && [ROLE[c.role][2], ROLE[c.role][1]],
                        c.score > 0 && ["score", `★ ${c.score}`],
                        c.favourites > 0 && [
                          "kanji",
                          `♥ ${compactNumber.format(c.favourites)}`,
                        ],
                      ].filter(Boolean),
                    })),
                  ],
                  [
                    "Episodes",
                    "episode",
                    mediaMatches.episodes.map((ep, i) => ({
                      key: `ep-${ep.mediaId}-${ep.number}-${i}`,
                      item: ep,
                      label: ep.titleJapanese || ep.title,
                      sub: [
                        `${ep.showTitle} Ep ${ep.number}`,
                        ep.titleRomanji,
                        ep.title,
                      ]
                        .filter(Boolean)
                        .join(" — "),
                      badges: ep.score > 0 ? [["score", `★ ${ep.score}`]] : [],
                    })),
                  ],
                ].map(([heading, kind, rows]) => (
                  <MatchGroup
                    key={kind}
                    heading={heading}
                    rows={rows}
                    emptyText="None in synced library"
                    onInsert={(target, item) =>
                      handleInsertMatch(target, kind, item)
                    }
                  />
                ))}
              </>
            )}

            {refTab === "proverbs" && (
              <>
                {proverbsError && (
                  <p class="error-note" role="alert">
                    Failed to load proverbs: {proverbsError}
                  </p>
                )}

                {[
                  ["Proverbs", "proverbs", proverbMatches.proverbs],
                  ["Yojijukugo", "yoji", proverbMatches.yoji],
                  ["Idioms", "idioms", proverbMatches.idioms],
                  ...(settings.includeVulgarProverbs ||
                  settings.includeDerogatoryProverbs
                    ? [["Vulgar & Derogatory", "spicy", proverbMatches.spicy]]
                    : []),
                ].map(([heading, groupKey, items]) => (
                  <MatchGroup
                    key={groupKey}
                    heading={heading}
                    emptyText="None in bundled list"
                    limit={PROVERB_GROUP_LIMIT}
                    expanded={Boolean(expandedProverbGroups[groupKey])}
                    onToggleExpand={() =>
                      setExpandedProverbGroups((prev) => ({
                        ...prev,
                        [groupKey]: !prev[groupKey],
                      }))
                    }
                    rows={items.map((e) => ({
                      key: `proverb-${e.id}`,
                      item: e,
                      label: e.t,
                      sub: [e.r, (e.g || []).join("; ")]
                        .filter(Boolean)
                        .join(" — "),
                      badges: [
                        PROVERB_KIND_META[e.k],
                        e.c && ["saved", "Common"],
                        e.via && ["media-type", `via ${e.via}`],
                      ].filter(Boolean),
                    }))}
                    onInsert={(target, item) =>
                      handleInsertMatch(target, "proverb", item)
                    }
                  />
                ))}

                <span class="muted">
                  Source:{" "}
                  <a
                    href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    JMdict (EDRDG)
                  </a>{" "}
                  (CC BY-SA 4.0).
                  {!settings.includeVulgarProverbs &&
                    !settings.includeDerogatoryProverbs &&
                    " Vulgar & derogatory entries are opt-in (Settings)."}
                </span>
              </>
            )}
          </section>
        </section>
      )}
      <footer class="build-stamp" title="Build timestamp">
        {import.meta.env.VITE_BUILD_TIME}
      </footer>
    </main>
  );
}

render(<App />, document.getElementById("app"));

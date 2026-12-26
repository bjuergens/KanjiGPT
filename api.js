import { debugLog } from "./storage.js";

const WK_BASE = "https://api.wanikani.com/v2";
const ANILIST_URL = "https://graphql.anilist.co";
const EPISODES_BASE = "https://api.tenrai.org/v1"; // Jikan public API shut down 2026-10

const MAX_IDS_PER_REQUEST = 200;
// Assumed WK study-note length that displays cleanly; see doc/todo.md.
export const NOTE_LIMIT = 420;

function assertMaxIds(ids, label) {
  if (ids.length > MAX_IDS_PER_REQUEST) {
    throw new Error(
      `Too many ${label} (${ids.length} > ${MAX_IDS_PER_REQUEST}); not supported yet`,
    );
  }
  return ids;
}

function sleep(ms) {
  return ms > 0
    ? new Promise((resolve) => setTimeout(resolve, ms))
    : Promise.resolve();
}

async function wkRequest(path, token, { method = "GET", body } = {}) {
  const url = path.startsWith("http") ? path : `${WK_BASE}${path}`;
  const t0 = performance.now();
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Wanikani-Revision": "20170710",
      ...(body ? { "Content-Type": "application/json; charset=utf-8" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  debugLog("wk", `${method} ${new URL(url).pathname}`, {
    status: res.status,
    ms: Math.round(performance.now() - t0),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `WaniKani ${res.status}: ${text.slice(0, 160) || res.statusText}`,
    );
  }
  return res.json();
}

async function wkPaginate(path, token, maxPages = 5) {
  const items = [];
  let next = path;
  let pages = 0;
  while (next && pages < maxPages) {
    const json = await wkRequest(next, token);
    if (Array.isArray(json.data)) items.push(...json.data);
    next = json.pages?.next_url || null;
    pages += 1;
  }
  if (next) {
    throw new Error(`WaniKani ${path}: more than ${maxPages} pages`);
  }
  return items;
}

export async function fetchWaniKaniQueue(token) {
  const [user, assignments, stats, materials] = await Promise.all([
    wkRequest("/user", token),
    wkPaginate(
      "/assignments?subject_types=vocabulary,kana_vocabulary,kanji&started=true&burned=false",
      token,
      4,
    ),
    wkPaginate(
      "/review_statistics?percentages_less_than=85&subject_types=vocabulary,kana_vocabulary,kanji",
      token,
      4,
    ),
    wkPaginate(
      "/study_materials?subject_types=vocabulary,kana_vocabulary,kanji",
      token,
      4,
    ),
  ]);

  const level = user?.data?.level;
  if (!Number.isInteger(level)) {
    throw new Error("WaniKani /user response missing level");
  }
  const upcomingLevels = level < 60 ? `${level},${level + 1}` : `${level}`;

  const statBySubject = new Map(stats.map((s) => [s.data.subject_id, s.data]));
  const materialBySubject = new Map(
    materials.map((m) => [
      m.data.subject_id,
      {
        id: m.id,
        meaningNote: m.data.meaning_note || "",
        readingNote: m.data.reading_note || "",
      },
    ]),
  );

  const startedIds = [...new Set(assignments.map((a) => a.data.subject_id))];
  const ids = assertMaxIds(startedIds, "started subjects");
  const [subjects, upcomingSubjects] = await Promise.all([
    ids.length ? wkPaginate(`/subjects?ids=${ids.join(",")}`, token, 2) : [],
    wkPaginate(
      `/subjects?levels=${upcomingLevels}&types=vocabulary,kana_vocabulary,kanji`,
      token,
      2,
    ),
  ]);

  const allPrimary = [...subjects, ...upcomingSubjects];
  const knownIds = new Set(allPrimary.map((s) => s.id));
  const compIds = [
    ...new Set(allPrimary.flatMap((s) => s.data.component_subject_ids || [])),
  ].filter((id) => !knownIds.has(id));
  const compSubjects = compIds.length
    ? await wkPaginate(
        `/subjects?ids=${assertMaxIds(compIds, "component subjects").join(",")}`,
        token,
        2,
      )
    : [];

  const subjectById = new Map(
    [...allPrimary, ...compSubjects].map((s) => [s.id, s]),
  );

  const toQueueItem = (s, { srsStage = 0, isUpcoming = false } = {}) => {
    const stat = isUpcoming ? null : statBySubject.get(s.id);
    const meaningIncorrect = stat?.meaning_incorrect || 0;
    const readingIncorrect = stat?.reading_incorrect || 0;
    const percentageCorrect = stat?.percentage_correct ?? 100;
    const isMistake = Boolean(stat);

    return {
      id: s.id,
      type: s.object,
      characters: s.data.characters || s.data.slug,
      level: s.data.level,
      meanings: (s.data.meanings || []).map((m) => m.meaning),
      readings: (s.data.readings || []).map((r) => r.reading),
      components: (s.data.component_subject_ids || [])
        .map((cid) => subjectById.get(cid))
        .filter(Boolean)
        .map((c) => ({
          characters: c.data.characters || c.data.slug,
          meaning: c.data.meanings?.[0]?.meaning || "",
        })),
      srsStage,
      percentageCorrect,
      meaningIncorrect,
      readingIncorrect,
      isMistake,
      isUpcoming,
      studyMaterial: materialBySubject.get(s.id) || null,
    };
  };

  const startedIdSet = new Set(startedIds);
  const activeItems = assignments
    .map((a) => {
      const s = subjectById.get(a.data.subject_id);
      return s ? toQueueItem(s, { srsStage: a.data.srs_stage }) : null;
    })
    .filter(Boolean);

  const upcomingItems = upcomingSubjects
    .filter((s) => !startedIdSet.has(s.id) && !s.data.hidden_at)
    .map((s) => toQueueItem(s, { isUpcoming: true }));

  return [...activeItems, ...upcomingItems].sort(
    (a, b) =>
      Number(a.isUpcoming) - Number(b.isUpcoming) ||
      (a.isUpcoming
        ? a.level - b.level ||
          Number(a.type !== "kanji") - Number(b.type !== "kanji") ||
          a.id - b.id
        : Number(b.isMistake) - Number(a.isMistake) ||
          a.percentageCorrect - b.percentageCorrect),
  );
}

// materialId: existing study_material id (PUT), or null to create one (POST).
export async function saveStudyMaterial(
  token,
  subjectId,
  materialId,
  { meaningNote, readingNote },
) {
  if (meaningNote === undefined && readingNote === undefined) {
    throw new Error(
      "At least one of meaningNote or readingNote must be provided.",
    );
  }
  const body = {
    study_material: {
      ...(materialId ? {} : { subject_id: subjectId }),
      ...(meaningNote !== undefined ? { meaning_note: meaningNote } : {}),
      ...(readingNote !== undefined ? { reading_note: readingNote } : {}),
    },
  };
  const json = materialId
    ? await wkRequest(`/study_materials/${materialId}`, token, {
        method: "PUT",
        body,
      })
    : await wkRequest("/study_materials", token, { method: "POST", body });
  return {
    id: json.id,
    meaningNote: json.data.meaning_note || "",
    readingNote: json.data.reading_note || "",
  };
}

async function aniListGraphQL(query, variables, label = "POST graphql") {
  const t0 = performance.now();
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  debugLog("anilist", label, {
    status: res.status,
    ms: Math.round(performance.now() - t0),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `AniList ${res.status}: ${text.slice(0, 160) || res.statusText}`,
    );
  }
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`AniList error: ${json.errors[0].message}`);
  }
  return json;
}

function computeRecentAt(entry) {
  const c = entry?.completedAt;
  if (c?.year) {
    return Math.floor(Date.UTC(c.year, (c.month || 1) - 1, c.day || 1) / 1000);
  }
  return Number(entry?.updatedAt) || 0;
}

export async function fetchAniListMediaList(userName, existingMedia = []) {
  const query = `
    query ($userName: String) {
      anime: MediaListCollection(userName: $userName, type: ANIME, status_in: [COMPLETED, CURRENT]) {
        lists {
          entries {
            score
            updatedAt
            completedAt { year month day }
            media {
              id
              idMal
              type
              title { romaji native english }
            }
          }
        }
      }
      manga: MediaListCollection(userName: $userName, type: MANGA, status_in: [COMPLETED, CURRENT]) {
        lists {
          entries {
            score
            updatedAt
            completedAt { year month day }
            media {
              id
              idMal
              type
              title { romaji native english }
            }
          }
        }
      }
    }
  `;
  const json = await aniListGraphQL(query, { userName }, "POST list");

  const existingById = new Map(
    existingMedia.filter((m) => m && m.id != null).map((m) => [m.id, m]),
  );

  const byId = new Map();
  const collect = (col, fallbackType) => {
    for (const list of col?.lists || []) {
      for (const entry of list.entries || []) {
        const media = entry?.media;
        if (!media || media.id == null) continue;
        const score = Number(entry.score) || 0;
        const recentAt = computeRecentAt(entry);
        const prev = byId.get(media.id);
        if (prev && prev.score >= score) continue;
        const cached = existingById.get(media.id);
        byId.set(media.id, {
          id: media.id,
          idMal: media.idMal ?? null,
          type: media.type || fallbackType,
          score,
          recentAt,
          title: {
            native: media.title?.native || "",
            romaji: media.title?.romaji || "",
            english: media.title?.english || "",
          },
          characters: cached?.characters || [],
          episodesList: cached?.episodesList || [],
          syncedAt: cached?.syncedAt || null,
          stale: cached?.stale ?? false,
        });
      }
    }
  };

  collect(json.data?.anime, "ANIME");
  collect(json.data?.manga, "MANGA");

  return [...byId.values()].sort(
    (a, b) => (b.score ?? 0) - (a.score ?? 0) || a.id - b.id,
  );
}

async function fetchEpisodesForShow(idMal) {
  const res = await fetch(`${EPISODES_BASE}/anime/${idMal}/episodes`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Tenrai ${res.status}: ${res.statusText}`);
  const json = await res.json();
  if (json.pagination?.has_next_page) {
    throw new Error(`Tenrai anime ${idMal}: paginated episodes not supported`);
  }
  return (json.data || []).map((ep) => ({
    number: ep.mal_id,
    titleJapanese: ep.title_japanese || "",
    titleRomanji: ep.title_romanji || "",
    title: ep.title || "",
  }));
}

export async function syncMediaBatch(
  mediaList,
  { batchSize = 10, delayMs = 350 } = {},
) {
  const selected = mediaList
    .filter((item) => !item.syncedAt || item.stale)
    .slice(0, batchSize);

  if (selected.length === 0) {
    return { mediaList, syncedCount: 0 };
  }

  const ids = selected.map((item) => item.id);
  const charQuery = `
    query ($ids: [Int], $perPage: Int) {
      Page(page: 1, perPage: $perPage) {
        media(id_in: $ids) {
          id
          characters(sort: ROLE, perPage: 25) {
            edges {
              role
              node {
                name { native full }
                favourites
              }
            }
          }
        }
      }
    }
  `;

  const charJson = await aniListGraphQL(
    charQuery,
    { ids, perPage: Math.max(10, selected.length) },
    "POST characters-batch",
  );

  const charsByMediaId = new Map();
  for (const m of charJson.data?.Page?.media || []) {
    const chars = (m.characters?.edges || []).map((edge) => ({
      native: edge.node?.name?.native || "",
      full: edge.node?.name?.full || "",
      role: edge.role || "",
      favourites: Number(edge.node?.favourites) || 0,
    }));
    charsByMediaId.set(m.id, chars);
  }

  const missing = ids.filter((id) => !charsByMediaId.has(id));
  if (missing.length) {
    throw new Error(`AniList returned no data for media ${missing.join(", ")}`);
  }

  const episodesByMediaId = new Map();
  let fetchedAnyJikan = false;

  for (let idx = 0; idx < selected.length; idx += 1) {
    const item = selected[idx];
    if (item.type !== "ANIME" || !item.idMal) {
      episodesByMediaId.set(item.id, []);
      continue;
    }
    if (fetchedAnyJikan) {
      await sleep(delayMs);
    }
    fetchedAnyJikan = true;
    episodesByMediaId.set(item.id, await fetchEpisodesForShow(item.idMal));
  }

  const now = new Date().toISOString();
  const selectedIds = new Set(ids);
  const updatedList = mediaList.map((item) => {
    if (!selectedIds.has(item.id)) return item;
    return {
      ...item,
      characters: charsByMediaId.get(item.id),
      episodesList: episodesByMediaId.has(item.id)
        ? episodesByMediaId.get(item.id)
        : item.episodesList || [],
      syncedAt: now,
      stale: false,
    };
  });

  return {
    mediaList: updatedList,
    syncedCount: selected.length,
  };
}

import { debugLog } from "./storage.js";

const WK_BASE = "https://api.wanikani.com/v2";
const ANILIST_URL = "https://graphql.anilist.co";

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
  return items;
}

export async function fetchWaniKaniQueue(token) {
  const [assignments, stats, materials] = await Promise.all([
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

  const ids = [...new Set(assignments.map((a) => a.data.subject_id))].slice(
    0,
    200,
  );
  if (ids.length === 0) return [];

  const subjects = await wkPaginate(`/subjects?ids=${ids.join(",")}`, token, 2);
  const compIds = [
    ...new Set(subjects.flatMap((s) => s.data.component_subject_ids || [])),
  ].filter((id) => !ids.includes(id));
  const compSubjects = compIds.length
    ? await wkPaginate(
        `/subjects?ids=${compIds.slice(0, 200).join(",")}`,
        token,
        2,
      )
    : [];

  const subjectById = new Map(
    [...subjects, ...compSubjects].map((s) => [s.id, s]),
  );

  return assignments
    .map((a) => {
      const s = subjectById.get(a.data.subject_id);
      if (!s) return null;
      const stat = statBySubject.get(s.id);
      const meanings = (s.data.meanings || []).map((m) => m.meaning);
      const readings = (s.data.readings || []).map((r) => r.reading);
      const components = (s.data.component_subject_ids || [])
        .map((cid) => subjectById.get(cid))
        .filter(Boolean)
        .map((c) => ({
          characters: c.data.characters || c.data.slug,
          meaning: c.data.meanings?.[0]?.meaning || "",
        }));
      const meaningIncorrect = stat?.meaning_incorrect || 0;
      const readingIncorrect = stat?.reading_incorrect || 0;
      const percentageCorrect = stat?.percentage_correct ?? 100;
      const isMistake =
        Boolean(stat) || meaningIncorrect > 0 || readingIncorrect > 0;

      return {
        id: s.id,
        type: s.object,
        characters: s.data.characters || s.data.slug,
        level: s.data.level,
        meanings,
        readings,
        components,
        srsStage: a.data.srs_stage,
        percentageCorrect,
        meaningIncorrect,
        readingIncorrect,
        isMistake,
        studyMaterial: materialBySubject.get(s.id) || null,
      };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        Number(b.isMistake) - Number(a.isMistake) ||
        a.percentageCorrect - b.percentageCorrect,
    );
}

export async function saveStudyMaterial(
  token,
  subjectId,
  existingId,
  { meaningNote, readingNote },
) {
  const payload = {
    study_material: {
      ...(existingId ? {} : { subject_id: subjectId }),
      meaning_note: meaningNote,
      reading_note: readingNote,
    },
  };
  const json = existingId
    ? await wkRequest(`/study_materials/${existingId}`, token, {
        method: "PUT",
        body: payload,
      })
    : await wkRequest("/study_materials", token, {
        method: "POST",
        body: payload,
      });
  return {
    id: json.id,
    meaningNote: json.data?.meaning_note ?? meaningNote,
    readingNote: json.data?.reading_note ?? readingNote,
  };
}

export async function fetchAniListTitles(userName) {
  const query = `
    query ($userName: String) {
      anime: MediaListCollection(userName: $userName, type: ANIME, status_in: [COMPLETED, CURRENT]) {
        lists { entries { media { title { romaji native english } } } }
      }
      manga: MediaListCollection(userName: $userName, type: MANGA, status_in: [COMPLETED, CURRENT]) {
        lists { entries { media { title { romaji native english } } } }
      }
    }
  `;
  const t0 = performance.now();
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables: { userName } }),
  });
  debugLog("anilist", "POST graphql", {
    status: res.status,
    ms: Math.round(performance.now() - t0),
  });
  const json = await res.json();
  if (!res.ok || json.errors?.length) {
    throw new Error(
      `AniList error: ${json.errors?.[0]?.message || res.statusText}`,
    );
  }
  const collect = (col) =>
    (col?.lists || []).flatMap((l) =>
      (l.entries || []).map((e) => {
        const t = e.media?.title || {};
        return [t.native, t.romaji, t.english].filter(Boolean).join(" / ");
      }),
    );
  return [
    ...new Set([...collect(json.data?.anime), ...collect(json.data?.manga)]),
  ];
}

function parseJsonResponse(text) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(cleaned);
}

export async function generateMnemonics({
  baseUrl,
  apiKey,
  model,
  item,
  anilistTitles = [],
  personalContext = "",
  count = 3,
}) {
  const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  const componentsText =
    item.components.map((c) => `${c.characters} (${c.meaning})`).join(", ") ||
    "none";
  const animeSample = anilistTitles.slice(0, 80).join("; ");

  const prompt = [
    `Create ${count} distinct, memorable Japanese mnemonic options for WaniKani item "${item.characters}" (${item.type}).`,
    `Meanings: ${item.meanings.join(", ")}`,
    `Readings: ${item.readings.join(", ") || "n/a"}`,
    `Components/radicals: ${componentsText}`,
    animeSample
      ? `User's known anime/manga (use when naturally relevant): ${animeSample}`
      : "",
    personalContext ? `User's personal background: ${personalContext}` : "",
    `Constraints: plain text only (no markdown/HTML), keep each meaning_note and reading_note under 420 characters so it fits WaniKani & Smouldering Durtles cleanly.`,
    `Return ONLY valid JSON: {"options":[{"title":"short label","source":"anime|personal|general","meaning_note":"...","reading_note":"..."}]}`,
  ]
    .filter(Boolean)
    .join("\n");

  const t0 = performance.now();
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "You write concise, vivid Japanese kanji/vocab mnemonics as strict JSON.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.8,
    }),
  });
  debugLog("llm", "POST chat/completions", {
    status: res.status,
    model,
    ms: Math.round(performance.now() - t0),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `LLM ${res.status}: ${text.slice(0, 160) || res.statusText}`,
    );
  }
  const json = await res.json();
  const content = json.choices?.[0]?.message?.content || "";
  const parsed = parseJsonResponse(content);
  if (!Array.isArray(parsed?.options) || parsed.options.length === 0) {
    throw new Error("LLM returned no mnemonic options");
  }
  return parsed.options.map((opt, idx) => ({
    id: `${item.id}-${Date.now()}-${idx}`,
    title: String(opt.title || `Option ${idx + 1}`),
    source: String(opt.source || "general"),
    meaningNote: String(opt.meaning_note || ""),
    readingNote: String(opt.reading_note || ""),
  }));
}

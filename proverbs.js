import { debugLog } from "./storage.js";

const KANJI_RE = /[\u4e00-\u9faf\u3005]/g;
const NO_RANK = Number.MAX_SAFE_INTEGER;

export const PROVERB_SORTS = [
  ["smart", "Smart"],
  ["common", "Common"],
  ["length", "Short"],
];

export const PROVERB_KIND_META = {
  vulg: ["mistake", "Vulgar"],
  derog: ["score", "Derogatory"],
};

export async function loadProverbs() {
  const t0 = performance.now();
  const res = await fetch("./proverb.jsonl.gz");
  if (!res.ok) throw new Error(`Proverbs ${res.status}: ${res.statusText}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = isGzip
    ? await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).text()
    : new TextDecoder().decode(bytes);
  const entries = text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  if (entries.length === 0) throw new Error("Proverbs dataset is empty");
  debugLog("proverbs", "Loaded proverb.jsonl.gz", {
    count: entries.length,
    ms: Math.round(performance.now() - t0),
  });
  return entries;
}

export function formatProverbSnippet(e) {
  const gloss = (e.g || []).slice(0, 2).join("; ");
  const head = e.r ? `${e.t} (${e.r})` : e.t;
  return gloss ? `${head}: ${gloss}` : head;
}

export function matchProverbs(
  entries,
  item,
  { includeVulgar = false, includeDerogatory = false, sortKey = "smart" } = {},
) {
  const empty = { proverbs: [], yoji: [], idioms: [], spicy: [], total: 0 };
  const chars = item?.characters?.trim();
  if (!chars || !entries.length) return empty;
  const kanji =
    chars.length > 1 ? [...new Set(chars.match(KANJI_RE) || [])] : [];

  const matched = [];
  for (const e of entries) {
    if (e.k === "vulg" && !includeVulgar) continue;
    if (e.k === "derog" && !includeDerogatory) continue;
    if (e.t.includes(chars)) {
      matched.push({ ...e, exact: true, via: "" });
    } else if (kanji.length > 0) {
      const hits = kanji.filter((k) => e.t.includes(k));
      if (hits.length > 0) {
        matched.push({ ...e, exact: false, via: hits.join("") });
      }
    }
  }

  const rank = (x) => x.f ?? NO_RANK;
  const exact = (x) => (x.exact ? 0 : 1);
  const common = (x) => (x.c ? 0 : 1);
  const cmp = {
    smart: (a, b) =>
      exact(a) - exact(b) ||
      common(a) - common(b) ||
      rank(a) - rank(b) ||
      a.t.length - b.t.length,
    common: (a, b) =>
      common(a) - common(b) ||
      rank(a) - rank(b) ||
      exact(a) - exact(b) ||
      a.t.length - b.t.length,
    length: (a, b) =>
      a.t.length - b.t.length || exact(a) - exact(b) || rank(a) - rank(b),
  }[sortKey];
  if (!cmp) throw new Error(`Unknown proverb sort key: ${sortKey}`);
  matched.sort(cmp);

  const out = {
    proverbs: [],
    yoji: [],
    idioms: [],
    spicy: [],
    total: matched.length,
  };
  const bucket = {
    proverb: out.proverbs,
    yoji: out.yoji,
    id: out.idioms,
    vulg: out.spicy,
    derog: out.spicy,
  };
  for (const m of matched) {
    const target = bucket[m.k];
    if (!target) throw new Error(`Unknown proverb kind: ${m.k}`);
    target.push(m);
  }
  return out;
}

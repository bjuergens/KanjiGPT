# `proverb.jsonl` — Source & Selection Notes

Lean record of how [`proverb.jsonl`](./proverb.jsonl) was built so it can be regenerated without keeping a build script in the repo.

## Sources & Licenses

- **Dictionary entries (100% of stored text, readings, and glosses):**
  [EDRDG JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) via [`scriptin/jmdict-simplified`](https://github.com/scriptin/jmdict-simplified) release `3.6.2+20261221203755` (`dictDate: 2026-12-21`).
  Licensed under **CC BY-SA 4.0** ([EDRDG Licence](https://www.edrdg.org/edrdg/licence.html)). This data file remains under CC BY-SA 4.0 separately from KanjiGPT's AGPL-3.0 code.
- **Frequency sort key (build-time ranking only; no Jiten text stored):**
  [Jiten](https://jiten.moe/frequency-dictionaries) Global Frequency CSV (`jiten-global-frequency.csv` via [`bee-san/bees-ultimate-kanji-dictionary`](https://github.com/bee-san/bees-ultimate-kanji-dictionary) latest release), **CC BY-SA 4.0**.
- **Proverb boost list (build-time membership check only; no `sepTN` text stored):**
  [`sepTN/kotowaza`](https://github.com/sepTN/kotowaza) `data/kotowaza.json` (`v1.0.1`, 70 entries, **MIT**) — 68/70 matched in JMdict.

## Schema (1 JSON object per line)

```jsonl
{"id":"1156630","t":"意思表示","r":"いしひょうじ","k":"yoji","g":["expressing one's feelings","communicating one's intention","declaration of intent"],"c":1,"f":12345}
```

- `id`: JMdict entry ID
- `t`: primary kanji form (prefers form without `rK`/`oK`/`iK`/`sK`)
- `r`: primary kana reading (prefers form without `rk`/`ok`/`ik`/`sk`)
- `k`: bucket (`vulg` | `derog` | `yoji` | `proverb` | `id`)
- `g`: up to 3 English glosses from the matched clean sense(s) only
- `c`: `1` when JMdict marks the entry `common: true` (omitted otherwise)
- `f`: best Jiten global frequency rank across entry forms (omitted if absent)

## Selection Rules

1. **Kanji-bearing only** (`kanji.length > 0`).
2. **Exclude `arch`, `obs`, `rare` at the sense level** (not entry level, so modern idioms with an archaic secondary sense are kept).
3. **Deduplicated by JMdict `id` in bucket order** (so `vulg`/`derog` idioms stay gated behind opt-in):
   - **`vulg` (all clean, any-sense):** **163** entries (only the `vulg`-tagged sense glosses are stored; opt-in in UI/LLM).
   - **`derog` (all clean, primary-sense):** **226** entries (opt-in in UI/LLM).
   - **`yoji` (top 600 of 1,794):** sorted by `common` → `sepTN` match → Jiten rank → JMdict common-kanji frequency → JMdict ID.
   - **`proverb` (top 200 of 935):** sorted by `common` → `sepTN` match → Jiten rank → shorter `t` → JMdict common-kanji frequency → JMdict ID (includes `sepTN`-matched JMdict entries even if tagged `quote`/untagged).
   - **`id` (top 200 of 1,348):** same sort as `proverb`.
4. **Total:** **1,389** entries (~199 KB raw JSONL; deployed as `proverb.jsonl.gz`, ~71 KB gzip-9).

## Refreshing

1. Download latest `jmdict-eng-3.*.json.tgz` from `scriptin/jmdict-simplified`, `jiten-global-frequency.csv` from Jiten / `bee-san/bees-ultimate-kanji-dictionary`, and `data/kotowaza.json` from `sepTN/kotowaza`.
2. Re-apply the filter/sort/bucket rules above, overwrite `proverb.jsonl`, and update `dictDate` + counts in this file.

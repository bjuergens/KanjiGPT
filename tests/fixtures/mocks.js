export const WK_ASSIGNMENTS = {
  data: [
    { id: 101, data: { subject_id: 1001, srs_stage: 2 } },
    { id: 102, data: { subject_id: 1002, srs_stage: 4 } },
  ],
  pages: { next_url: null },
};

export const WK_REVIEW_STATS = {
  data: [
    {
      id: 201,
      data: {
        subject_id: 1001,
        meaning_incorrect: 4,
        reading_incorrect: 2,
        percentage_correct: 62,
      },
    },
  ],
  pages: { next_url: null },
};

export const WK_STUDY_MATERIALS = {
  data: [],
  pages: { next_url: null },
};

export const WK_SUBJECTS = {
  data: [
    {
      id: 1001,
      object: "kanji",
      data: {
        characters: "告",
        level: 14,
        meanings: [{ meaning: "Announce" }, { meaning: "Confess" }],
        readings: [{ reading: "こく" }, { reading: "つ" }],
        component_subject_ids: [2001],
        meaning_mnemonic:
          "A <radical>cow</radical> with a <radical>mouth</radical> stands up to <kanji>announce</kanji> the news.",
        meaning_hint: "Picture a loud cow announcing things.",
        reading_mnemonic:
          "The cow shouts <reading>こく</reading> like a cuckoo clock.",
        reading_hint: "Cuckoo sounds like <ja>こく</ja>.",
      },
    },
    {
      id: 1002,
      object: "vocabulary",
      data: {
        characters: "熊",
        level: 30,
        meanings: [{ meaning: "Bear" }],
        readings: [{ reading: "くま" }],
        component_subject_ids: [],
        meaning_mnemonic:
          "This <vocabulary>bear</vocabulary> has four little legs.",
        meaning_hint: "",
        reading_mnemonic: "A bear named <reading>Kuma</reading>.",
        reading_hint: "",
      },
    },
  ],
  pages: { next_url: null },
};

export const WK_USER = {
  data: {
    level: 14,
  },
};

export const WK_UPCOMING_SUBJECTS = {
  data: [
    // Duplicate of started subject 1001 to verify deduplication
    WK_SUBJECTS.data[0],
    {
      id: 1004,
      object: "vocabulary",
      data: {
        characters: "告白",
        level: 15,
        meanings: [{ meaning: "Confession" }],
        readings: [{ reading: "こくはく" }],
        component_subject_ids: [1001],
        meaning_mnemonic: "Announcing something white and pure.",
        meaning_hint: "",
        reading_mnemonic: "Read as こくはく.",
        reading_hint: "",
      },
    },
    {
      id: 1003,
      object: "kanji",
      data: {
        characters: "白",
        level: 14,
        meanings: [{ meaning: "White" }],
        readings: [{ reading: "はく" }, { reading: "しろ" }],
        component_subject_ids: [],
        meaning_mnemonic: "A drop on top of the sun is blindingly white.",
        meaning_hint: "",
        reading_mnemonic: "Haku is white.",
        reading_hint: "",
      },
    },
  ],
  pages: { next_url: null },
};

export const WK_COMPONENTS = {
  data: [
    {
      id: 2001,
      object: "radical",
      data: {
        characters: "口",
        slug: "mouth",
        meanings: [{ meaning: "Mouth" }],
      },
    },
  ],
  pages: { next_url: null },
};

export const ANILIST_LIST_RESPONSE = {
  data: {
    anime: {
      lists: [
        {
          entries: [
            {
              score: 95,
              updatedAt: 1700000000,
              completedAt: { year: 2024, month: 5, day: 12 },
              media: {
                id: 101921,
                idMal: 37999,
                type: "ANIME",
                episodes: 12,
                title: {
                  native: "かぐや様は告らせたい",
                  romaji: "Kaguya-sama wa Kokurasetai",
                  english: "Kaguya-sama: Love is War",
                },
              },
            },
          ],
        },
      ],
    },
    manga: {
      lists: [
        {
          entries: [
            {
              score: 80,
              updatedAt: 1710000000,
              completedAt: { year: 2025, month: 1, day: 10 },
              media: {
                id: 30001,
                idMal: 100,
                type: "MANGA",
                episodes: null,
                title: {
                  native: "熊の冒険",
                  romaji: "Kuma no Bouken",
                  english: "Bear Adventure",
                },
              },
            },
          ],
        },
      ],
    },
  },
};

export const ANILIST_CHARACTERS_RESPONSE = {
  data: {
    Page: {
      media: [
        {
          id: 101921,
          characters: {
            edges: [
              {
                role: "MAIN",
                node: {
                  name: {
                    native: "告人",
                    full: "Akito",
                    alternative: [],
                  },
                  favourites: 1250,
                },
              },
              {
                role: "MAIN",
                node: {
                  name: {
                    native: "四宮かぐや",
                    full: "Kaguya Shinomiya",
                    alternative: [],
                  },
                  favourites: 25000,
                },
              },
            ],
          },
        },
        {
          id: 30001,
          characters: {
            edges: [
              {
                role: "SUPPORTING",
                node: {
                  name: {
                    native: "熊吉",
                    full: "Kumakichi",
                    alternative: [],
                  },
                  favourites: 42,
                },
              },
            ],
          },
        },
      ],
    },
  },
};

export const EPISODES_RESPONSE = {
  pagination: { has_next_page: false },
  data: [
    {
      mal_id: 12,
      title: "Kaguya Wants to Be Confessed To",
      title_japanese: "かぐや様は告らせたい",
      title_romanji: "Kaguya-sama wa Kokurasetai",
    },
  ],
};

export const LLM_RESPONSE = {
  choices: [
    {
      message: {
        content: JSON.stringify({
          options: [
            {
              title: "Kaguya-sama Confession",
              source: "anime",
              reason:
                "Uses the user's top-rated matched anime title instead of WK's generic cow story.",
              meaning_note:
                "From かぐや様は告らせたい — using your mouth (口) to announce a confession!",
              reading_note: "Kokurasetai starts with こく (koku).",
            },
            {
              title: "XSS Probe Option",
              source: "general",
              reason: "Tests plain-text rendering safety.",
              meaning_note:
                "<img src=x onerror=window.__xss=1> Plain text announcement.",
              reading_note: null,
            },
          ],
        }),
      },
    },
  ],
};

export const LLM_EMPTY_RESPONSE = {
  choices: [
    {
      message: {
        content: JSON.stringify({ options: [] }),
      },
    },
  ],
};

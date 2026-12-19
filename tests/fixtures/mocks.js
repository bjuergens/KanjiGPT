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

export const ANILIST_RESPONSE = {
  data: {
    anime: {
      lists: [
        {
          entries: [
            {
              media: {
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
    manga: { lists: [] },
  },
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
              meaning_note:
                "From かぐや様は告らせたい — using your mouth (口) to announce a confession!",
              reading_note: "Kokurasetai starts with こく (koku).",
            },
            {
              title: "XSS Probe Option",
              source: "general",
              meaning_note:
                "<img src=x onerror=window.__xss=1> Plain text announcement.",
              reading_note: "こく like a cuckoo clock announcing the hour.",
            },
          ],
        }),
      },
    },
  ],
};

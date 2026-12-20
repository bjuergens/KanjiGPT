import { expect, test } from "@playwright/test";
import {
  ANILIST_CHARACTERS_RESPONSE,
  ANILIST_LIST_RESPONSE,
  JIKAN_EPISODES_RESPONSE,
  LLM_EMPTY_RESPONSE,
  LLM_RESPONSE,
  WK_ASSIGNMENTS,
  WK_COMPONENTS,
  WK_REVIEW_STATS,
  WK_STUDY_MATERIALS,
  WK_SUBJECTS,
} from "./fixtures/mocks.js";

async function mockApis(
  page,
  { writes = [], getLlm = () => LLM_RESPONSE } = {},
) {
  const stored = new Map();

  await page.route("https://api.wanikani.com/v2/**", (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname.endsWith("/assignments"))
      return route.fulfill({ json: WK_ASSIGNMENTS });
    if (url.pathname.endsWith("/review_statistics"))
      return route.fulfill({ json: WK_REVIEW_STATS });
    if (url.pathname.endsWith("/study_materials") && method === "GET") {
      const id = Number(url.searchParams.get("subject_ids"));
      const rec = id ? stored.get(id) : null;
      return route.fulfill({
        json: id
          ? { data: rec ? [rec] : [], pages: { next_url: null } }
          : WK_STUDY_MATERIALS,
      });
    }
    if (url.pathname.endsWith("/subjects")) {
      const ids = url.searchParams.get("ids") || "";
      return route.fulfill({
        json:
          ids.includes("2001") && !ids.includes("1001")
            ? WK_COMPONENTS
            : WK_SUBJECTS,
      });
    }
    if (url.pathname.includes("/study_materials")) {
      const payload = route.request().postDataJSON();
      writes.push({ method, payload });
      const subjectId = payload.study_material.subject_id || 1001;
      const rec = {
        id: 9001,
        data: {
          ...(stored.get(subjectId)?.data || {}),
          ...payload.study_material,
        },
      };
      stored.set(subjectId, rec);
      return route.fulfill({
        status: method === "POST" ? 201 : 200,
        json: rec,
      });
    }
    return route.fulfill({ status: 404, json: { error: "Unmocked WK route" } });
  });

  await page.route("https://graphql.anilist.co", (route) => {
    const body = route.request().postDataJSON();
    return route.fulfill({
      json: body?.query?.includes("characters(")
        ? ANILIST_CHARACTERS_RESPONSE
        : ANILIST_LIST_RESPONSE,
    });
  });

  await page.route("https://api.jikan.moe/v4/anime/*/episodes*", (route) =>
    route.fulfill({ json: JIKAN_EPISODES_RESPONSE }),
  );

  await page.route("https://openrouter.ai/api/v1/chat/completions", (route) =>
    route.fulfill({ json: getLlm() }),
  );
}

async function setupAndOpenKanji(page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("WaniKani API v2 Token").fill("wk-token");
  await page.getByLabel("LLM API Key", { exact: true }).fill("llm-key");
  await page.getByLabel("AniList Username (public profile)").fill("demo-user");
  await page.getByRole("button", { name: /Sync AniList List/ }).click();
  await expect(page.getByText("Synced 0 / 2")).toBeVisible();
  await page.getByRole("button", { name: "Sync Next 10 Shows" }).click();
  await expect(page.getByText("Synced 2 / 2")).toBeVisible();

  await page.getByRole("button", { name: /Queue/ }).click();
  await page.getByRole("button", { name: "Sync WaniKani" }).click();
  await page.getByRole("button", { name: "Generate" }).first().click();
}

test("deterministic media matches appear immediately after top-10 sync and reset works", async ({
  page,
}) => {
  await mockApis(page);
  await setupAndOpenKanji(page);

  const matches = page.getByRole("region", { name: "Media Matches" });
  await expect(matches.getByText("Shows (1)")).toBeVisible();
  await expect(matches.getByText("Characters (1)")).toBeVisible();
  await expect(matches.getByText("Episodes (1)")).toBeVisible();
  await expect(matches.getByText("告人")).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Reset Sync" }).click();
  await expect(page.getByText("Synced 0 / 2")).toBeVisible();
});

test("partial save omits untouched note and empty LLM response stays blank", async ({
  page,
}) => {
  const writes = [];
  let llm = LLM_RESPONSE;
  await mockApis(page, { writes, getLlm: () => llm });
  await setupAndOpenKanji(page);

  await page.getByRole("button", { name: "Generate Options" }).click();
  await expect(page.getByText("Kaguya-sama Confession")).toBeVisible();
  await page.getByRole("button", { name: "Save Meaning" }).first().click();
  await expect(page.getByRole("status")).toContainText("Saved meaning note");
  expect("reading_note" in writes[0].payload.study_material).toBe(false);

  llm = LLM_EMPTY_RESPONSE;
  await page.getByRole("button", { name: "Generate Options" }).click();
  await expect(
    page.getByText("No additive mnemonic found — left blank."),
  ).toBeVisible();
});

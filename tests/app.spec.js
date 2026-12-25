import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  ANILIST_CHARACTERS_RESPONSE,
  ANILIST_LIST_RESPONSE,
  EPISODES_RESPONSE,
  LLM_EMPTY_RESPONSE,
  LLM_RESPONSE,
  WK_ASSIGNMENTS,
  WK_COMPONENTS,
  WK_REVIEW_STATS,
  WK_STUDY_MATERIALS,
  WK_SUBJECTS,
  WK_UPCOMING_SUBJECTS,
  WK_USER,
} from "./fixtures/mocks.js";

const diagnostics = new WeakMap();

test.beforeEach(({ page }) => {
  const events = [];
  const pageErrors = [];
  page.on("console", (msg) =>
    events.push(`[console.${msg.type()}] ${msg.text()}`),
  );
  page.on("pageerror", (err) => {
    const line = `[pageerror] ${err.message}`;
    events.push(line);
    pageErrors.push(line);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      events.push(
        `[http ${res.status()}] ${res.request().method()} ${res.url()}`,
      );
    }
  });
  diagnostics.set(page, { events, pageErrors });
});

test.afterEach(async ({ page }, testInfo) => {
  const diag = diagnostics.get(page);
  if (!diag) return;
  try {
    if (testInfo.status === testInfo.expectedStatus) {
      expect(diag.pageErrors).toEqual([]);
    }
  } finally {
    if (
      testInfo.status !== testInfo.expectedStatus ||
      diag.pageErrors.length > 0
    ) {
      const appLog = await page
        .evaluate(() => window.__debugLog?.() ?? "(none)")
        .catch(() => "(unavailable)");
      console.log(
        `\n--- Playwright Diagnostics (${testInfo.title}) ---\n${diag.events.join("\n")}\n--- __debugLog ---\n${appLog}\n`,
      );
    }
  }
});

async function mockApis(
  page,
  { writes = [], getLlm = () => LLM_RESPONSE } = {},
) {
  const stored = new Map();

  await page.route("https://api.wanikani.com/v2/**", (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname.endsWith("/user")) return route.fulfill({ json: WK_USER });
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
      if (url.searchParams.get("levels")) {
        return route.fulfill({ json: WK_UPCOMING_SUBJECTS });
      }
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

  await page.route("https://api.tenrai.org/v1/anime/*/episodes*", (route) =>
    route.fulfill({ json: EPISODES_RESPONSE }),
  );

  await page.route("https://openrouter.ai/api/v1/chat/completions", (route) =>
    route.fulfill({ json: getLlm() }),
  );
}

async function setupAndOpenKanji(page) {
  await page.goto("/");
  await expect(page.getByTitle("Build timestamp")).toHaveText(
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
  );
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

test("media matches show badges, insert into WK note drafts, and sort by criteria", async ({
  page,
}) => {
  const writes = [];
  const edge = (native, full, role, favourites) => ({
    role,
    node: { name: { native, full }, favourites },
  });
  await mockApis(page, { writes });
  await page.route("https://graphql.anilist.co", (route) => {
    const isChars = route
      .request()
      .postDataJSON()
      ?.query?.includes("characters(");
    return route.fulfill({
      json: isChars
        ? {
            data: {
              Page: {
                media: [
                  {
                    id: 101921,
                    characters: {
                      edges: [
                        edge("告", "Shorty", "BACKGROUND", 5),
                        edge("告人長い名前", "Main Hero", "MAIN", 4200),
                      ],
                    },
                  },
                  {
                    id: 30001,
                    characters: {
                      edges: [edge("告太", "Chouta", "SUPPORTING", 800)],
                    },
                  },
                ],
              },
            },
          }
        : ANILIST_LIST_RESPONSE,
    });
  });

  await setupAndOpenKanji(page);

  const matches = page.getByRole("region", { name: "Media Matches" });
  await expect(matches.getByText("★ 95").first()).toBeVisible();
  await expect(matches.getByText("Anime")).toBeVisible();
  await expect(matches.getByText("Main", { exact: true })).toBeVisible();
  await expect(matches.getByText("♥ 4.2K")).toBeVisible();

  const charNames = matches
    .locator(".matches-group")
    .nth(1)
    .locator(".match-native");

  await matches.getByRole("button", { name: "Short" }).click();
  await expect(charNames).toHaveText(["告", "告太", "告人長い名前"]);

  await matches.getByRole("button", { name: "Role" }).click();
  await expect(charNames).toHaveText(["告人長い名前", "告太", "告"]);

  await matches.getByRole("button", { name: "Recent" }).click();
  await expect(charNames.first()).toHaveText("告太");

  await matches.getByRole("button", { name: "Favs" }).click();
  await expect(charNames).toHaveText(["告人長い名前", "告太", "告"]);

  await matches
    .getByRole("button", { name: "Insert 告太 into meaning note" })
    .click();
  await expect(page.getByLabel("WK Meaning Note")).toHaveValue(
    "Chouta (告太) — Bear Adventure",
  );
  await page.getByRole("button", { name: "Save Notes" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved meaning note" }),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].payload.study_material.meaning_note).toBe(
    "Chouta (告太) — Bear Adventure",
  );
  expect("reading_note" in writes[0].payload.study_material).toBe(false);

  await matches
    .getByRole("button", {
      name: "Insert かぐや様は告らせたい into reading note",
    })
    .first()
    .click();
  await expect(page.getByLabel("WK Reading Note")).toHaveValue(
    "かぐや様は告らせたい (Kaguya-sama: Love is War)",
  );
  await page.getByRole("button", { name: "Save Notes" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved reading note" }),
  ).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[1].payload.study_material.reading_note).toBe(
    "かぐや様は告らせたい (Kaguya-sama: Love is War)",
  );
  expect("meaning_note" in writes[1].payload.study_material).toBe(false);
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
  await expect(
    page.getByRole("status").filter({ hasText: "Saved meaning note" }),
  ).toBeVisible();
  expect("reading_note" in writes[0].payload.study_material).toBe(false);

  llm = LLM_EMPTY_RESPONSE;
  await page.getByRole("button", { name: "Generate Options" }).click();
  await expect(
    page.getByText("No additive mnemonic found — left blank."),
  ).toBeVisible();
});

test("late results and drafts stay with the item they belong to", async ({
  page,
}) => {
  const writes = [];
  await mockApis(page, { writes });
  const llmGate = Promise.withResolvers();
  await page.route(
    "https://openrouter.ai/api/v1/chat/completions",
    async (route) => {
      await llmGate.promise;
      await route.fulfill({ json: LLM_RESPONSE });
    },
  );
  await setupAndOpenKanji(page);
  const openFromQueue = async (index) => {
    await page.getByRole("button", { name: "Back to Queue" }).click();
    await page
      .getByRole("button", { name: "Generate", exact: true })
      .nth(index)
      .click();
  };
  const meaningNote = page.getByLabel("WK Meaning Note");
  const option = page.getByText("Kaguya-sama Confession");

  // Generate for 告, then switch to 熊 before the LLM answers
  await meaningNote.fill("draft for 告");
  await page.getByRole("button", { name: "Generate Options" }).click();
  await openFromQueue(1);
  await expect(page.locator(".jp")).toHaveText("熊");
  await expect(meaningNote).toHaveValue("");
  llmGate.resolve();
  await expect(
    page.getByRole("button", { name: "Generate Options" }),
  ).toBeEnabled();
  await expect(option).toHaveCount(0);

  await openFromQueue(0);
  await expect(page.locator(".jp")).toHaveText("告");
  await expect(option).toBeVisible();
  await expect(meaningNote).toHaveValue("draft for 告");

  await page.getByRole("button", { name: "Save Meaning" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved meaning note for 告" }),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].payload.study_material.subject_id).toBe(1001);
  await expect(meaningNote).toHaveValue(/^From かぐや様/);
});

test("episode API failure aborts sync and shows error toast", async ({
  page,
}) => {
  await mockApis(page);
  await page.route("https://api.tenrai.org/v1/**", (route) =>
    route.abort("failed"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("AniList Username (public profile)").fill("demo-user");
  await page.getByRole("button", { name: /Sync AniList List/ }).click();
  await page.getByRole("button", { name: "Sync Next 10 Shows" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Sync failed:" }),
  ).toBeVisible();
  await expect(page.getByText("Synced 0 / 2")).toBeVisible();
});

test("upcoming lessons from current and next level appear in queue and filter", async ({
  page,
}) => {
  await mockApis(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("WaniKani API v2 Token").fill("wk-token");
  await page.getByRole("button", { name: /Queue/ }).click();
  await page.getByRole("button", { name: "Sync WaniKani" }).click();

  // 2 active + 2 upcoming (duplicate started subject 1001 deduplicated)
  const cards = page.locator("article.card .jp");
  await expect(cards).toHaveText(["告", "熊", "白", "告白"]);
  await expect(page.getByText("Lv 14 · upcoming")).toBeVisible();
  await expect(page.getByText("Lv 15 · upcoming")).toBeVisible();

  await page.getByRole("button", { name: "Upcoming" }).click();
  await expect(cards).toHaveText(["白", "告白"]);
});

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

async function startDistServer() {
  const distDir = join(process.cwd(), "dist");
  let overrideBuildId = null;

  const server = createServer((req, res) => {
    const reqPath = new URL(req.url, "http://127.0.0.1").pathname;
    const relPath =
      reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
    const filePath = join(distDir, relPath);
    try {
      let body = readFileSync(filePath);
      if (relPath === "sw.js" && overrideBuildId) {
        body = Buffer.from(
          body
            .toString("utf8")
            .replace(
              /const BUILD_ID = "[^"]+";/,
              `const BUILD_ID = "${overrideBuildId}";`,
            ),
        );
      }
      res.writeHead(200, {
        "Content-Type":
          MIME_TYPES[extname(filePath)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    setBuildId(next) {
      overrideBuildId = next;
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

test("service worker update banner prompts reload and preserves localStorage + IndexedDB", async ({
  page,
}) => {
  await mockApis(page);
  const server = await startDistServer();

  try {
    await page.goto(server.url);

    // Wait for initial SW registration to activate and claim the page
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) =>
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            resolve,
            {
              once: true,
            },
          ),
        );
      }
    });

    // First install must NOT show an update banner
    const updateRegion = page.getByRole("region", { name: "App update" });
    await expect(updateRegion).toHaveCount(0);

    // Populate localStorage settings and IndexedDB API cache
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("WaniKani API v2 Token").fill("wk-persist-token");
    await page.getByLabel("Personal Context").fill("Keep me across reloads.");
    await page.getByRole("button", { name: /Queue/ }).click();
    await page.getByRole("button", { name: "Sync WaniKani" }).click();
    await expect(page.getByText("告", { exact: true })).toBeVisible();

    // Publish a newer stamped sw.js (different BUILD_ID) on the server
    server.setBuildId("v2-test-build");

    // Trigger manual update check in Settings
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Check for Updates" }).click();
    await expect(updateRegion).toBeVisible();
    await expect(updateRegion).toContainText("Update available");

    // Dismissing hides the banner; re-checking surfaces it again
    await updateRegion.getByRole("button", { name: "Later" }).click();
    await expect(updateRegion).toHaveCount(0);
    await page.getByRole("button", { name: "Check for Updates" }).click();
    await expect(updateRegion).toBeVisible();

    // Clicking Reload activates the waiting SW and reloads the page
    await Promise.all([
      page.waitForEvent("load"),
      updateRegion.getByRole("button", { name: "Reload" }).click(),
    ]);

    await expect(updateRegion).toHaveCount(0);

    // Verify old SW cache was replaced by v2-test-build
    const cacheKeys = await page.evaluate(() => caches.keys());
    expect(cacheKeys.some((k) => k.endsWith("v2-test-build"))).toBe(true);
    expect(cacheKeys.filter((k) => k.startsWith("kanjigpt-"))).toHaveLength(1);

    // Verify IndexedDB API cache and localStorage settings survived reload
    await expect(page.getByText("告", { exact: true })).toBeVisible();
    await expect(page.getByText("熊")).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByLabel("WaniKani API v2 Token")).toHaveValue(
      "wk-persist-token",
    );
    await expect(page.getByLabel("Personal Context")).toHaveValue(
      "Keep me across reloads.",
    );
  } finally {
    await server.close();
  }
});

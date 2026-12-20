import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  ANILIST_RESPONSE,
  LLM_RESPONSE,
  WK_ASSIGNMENTS,
  WK_COMPONENTS,
  WK_REVIEW_STATS,
  WK_STUDY_MATERIALS,
  WK_SUBJECTS,
} from "./fixtures/mocks.js";

function attachDiagnostics(page) {
  const events = [];
  const pageErrors = [];

  page.on("console", (msg) => {
    events.push(`[console.${msg.type()}] ${msg.text()}`);
  });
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

  return {
    pageErrors,
    async dumpOnFailure(testInfo) {
      if (testInfo.status === testInfo.expectedStatus) return;
      const appLog = await page
        .evaluate(() => window.__debugLog?.() ?? "(none)")
        .catch(() => "(unavailable)");
      console.error(
        `\n--- Playwright Diagnostics (${testInfo.title}) ---\n${events.join("\n")}\n--- __debugLog ---\n${appLog}\n`,
      );
    },
  };
}

async function mockApis(page, onStudyMaterialWrite) {
  await page.route("https://api.wanikani.com/v2/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname.endsWith("/assignments")) {
      return route.fulfill({ json: WK_ASSIGNMENTS });
    }
    if (url.pathname.endsWith("/review_statistics")) {
      return route.fulfill({ json: WK_REVIEW_STATS });
    }
    if (url.pathname.endsWith("/study_materials") && method === "GET") {
      return route.fulfill({ json: WK_STUDY_MATERIALS });
    }
    if (url.pathname.endsWith("/subjects")) {
      const ids = url.searchParams.get("ids") || "";
      const body =
        ids.includes("2001") && !ids.includes("1001")
          ? WK_COMPONENTS
          : WK_SUBJECTS;
      return route.fulfill({ json: body });
    }
    if (
      url.pathname.includes("/study_materials") &&
      (method === "POST" || method === "PUT")
    ) {
      const payload = route.request().postDataJSON();
      onStudyMaterialWrite?.(method, payload);
      return route.fulfill({
        status: method === "POST" ? 201 : 200,
        json: {
          id: 9001,
          data: payload.study_material,
        },
      });
    }
    return route.fulfill({ status: 404, json: { error: "Unmocked WK route" } });
  });

  await page.route("https://graphql.anilist.co", (route) =>
    route.fulfill({ json: ANILIST_RESPONSE }),
  );
  await page.route("https://openrouter.ai/api/v1/chat/completions", (route) =>
    route.fulfill({ json: LLM_RESPONSE }),
  );
}

test("end-to-end: settings, sync, filter, generate, edit, save, and redacted debug log", async ({
  page,
}, testInfo) => {
  const diag = attachDiagnostics(page);
  const writes = [];
  await mockApis(page, (method, payload) => writes.push({ method, payload }));

  try {
    await page.goto("/");

    // 1. Configure settings & sync AniList
    await page.getByRole("button", { name: "Settings" }).click();

    await page
      .getByRole("button", { name: "How to create a WaniKani token" })
      .click();
    await expect(
      page.getByRole("link", { name: "WaniKani Personal Access Tokens" }),
    ).toHaveAttribute(
      "href",
      "https://www.wanikani.com/settings/personal_access_tokens",
    );

    await page
      .getByRole("button", { name: "How to create an LLM API key" })
      .click();
    await expect(
      page.getByRole("link", { name: "OpenRouter Keys" }),
    ).toHaveAttribute("href", "https://openrouter.ai/settings/keys");

    await page.getByLabel("WaniKani API v2 Token").fill("wk-secret-token-123");
    await page
      .getByLabel("LLM API Key", { exact: true })
      .fill("sk-or-secret-key-456");
    await page
      .getByLabel("AniList Username (public profile)")
      .fill("demo-user");
    await page.getByLabel("Personal Context").fill("Spent time in Bern.");
    await page.getByRole("button", { name: /Sync AniList/ }).click();
    await expect(page.getByRole("status")).toContainText(
      "Synced 1 AniList titles.",
    );

    // Verify debug log redacts secrets
    const rawReport = await page.evaluate(() => window.__debugLog());
    expect(rawReport).not.toContain("wk-secret-token-123");
    expect(rawReport).not.toContain("sk-or-secret-key-456");
    expect(rawReport).toContain('"hasWkToken": true');
    expect(rawReport).toContain('"hasLlmApiKey": true');

    // 2. Sync WaniKani & filter queue
    await page.getByRole("button", { name: /Queue/ }).click();
    await page.getByRole("button", { name: "Sync WaniKani" }).click();
    await expect(page.getByText("告")).toBeVisible();
    await expect(page.getByText("熊")).toBeVisible();

    await page.getByRole("button", { name: "Mistakes" }).click();
    await expect(page.getByText("告")).toBeVisible();
    await expect(page.getByText("熊")).toHaveCount(0);

    // 3. Open item, generate multiple options, check XSS safety, edit & save
    await page.getByRole("button", { name: "Generate" }).first().click();
    await page.getByRole("button", { name: "Generate Options" }).click();
    await expect(page.getByText("Kaguya-sama Confession")).toBeVisible();
    await expect(page.getByText("XSS Probe Option")).toBeVisible();

    // Ensure XSS payload in LLM output did NOT execute
    const xssTriggered = await page.evaluate(() => Boolean(window.__xss));
    expect(xssTriggered).toBe(false);

    // Edit first mnemonic meaning note and save to WaniKani
    const firstMeaning = page.getByLabel("Meaning Note").first();
    await firstMeaning.fill("Kaguya-sama: use your mouth (口) to confess!");
    await page
      .getByRole("button", { name: "Save to WaniKani" })
      .first()
      .click();
    await expect(page.getByRole("status")).toContainText(
      "Saved mnemonic for 告 to WaniKani.",
    );

    expect(writes).toHaveLength(1);
    expect(writes[0].method).toBe("POST");
    expect(writes[0].payload.study_material).toEqual({
      subject_id: 1001,
      meaning_note: "Kaguya-sama: use your mouth (口) to confess!",
      reading_note: "Kokurasetai starts with こく (koku).",
    });

    expect(diag.pageErrors).toEqual([]);
  } finally {
    await diag.dumpOnFailure(testInfo);
  }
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
}, testInfo) => {
  const diag = attachDiagnostics(page);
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
    await expect(page.getByText("告")).toBeVisible();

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
    await expect(page.getByText("告")).toBeVisible();
    await expect(page.getByText("熊")).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByLabel("WaniKani API v2 Token")).toHaveValue(
      "wk-persist-token",
    );
    await expect(page.getByLabel("Personal Context")).toHaveValue(
      "Keep me across reloads.",
    );

    expect(diag.pageErrors).toEqual([]);
  } finally {
    await server.close();
    await diag.dumpOnFailure(testInfo);
  }
});

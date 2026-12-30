// Headless run of the workspace-sections harness (hide project + native-menu options, v35).
// Needs the harness served on :8123 (`python3 -m http.server 8123 -d test` after `node test/build.mjs`)
// and a playwright-core install with its chromium-headless-shell in ~/.cache/ms-playwright.
//
// Usage: PLAYWRIGHT_CORE=<dir with node_modules/playwright-core> node test/e2e.mjs
//        (default: ../../CogmindTheme/node_modules — a sibling plugin in this repo)
import { createRequire } from "node:module";
const require = createRequire(process.env.PLAYWRIGHT_CORE ?? new URL("../../CogmindTheme/node_modules/", import.meta.url).pathname);
const { chromium } = require("playwright-core");

const HARNESS_URL = "http://127.0.0.1:8123/?nocache=" + Date.now();
const R = {};
const fail = [];
const check = (name, ok, detail) => { R[name] = detail === undefined ? ok : { ok, detail }; if (!ok) fail.push(name); };

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
page.on("pageerror", (e) => { R.pageerror = String(e); fail.push("pageerror"); });
await page.goto(HARNESS_URL, { waitUntil: "load" });
await page.waitForSelector('[data-testid="ws-wks_fe378dca690ced20"]', { timeout: 15000 });

const store = (fn, arg) => page.evaluate(fn, arg);
const rows = () => page.$$eval('[data-testid^="ws-"]', (els) => els.map((e) => e.getAttribute("data-testid")));
const menuItems = () => page.$$eval('[role="menuitem"]', (els) =>
  els.map((e) => ({ label: e.textContent.trim(), disabled: e.getAttribute("aria-disabled") === "true" })));
const openMenu = async (id) => {
  const box = await page.locator(`[data-testid="ws-${id}"]`).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
  await page.waitForSelector('[role="menuitem"]', { timeout: 3000 });
};
const clickItem = async (label) => {
  await page.locator('[role="menuitem"]', { hasText: label }).click();
  await page.waitForTimeout(150);
};

// --- A. Menu state depends on the agent: wks_fe378… (agent idx 6: closed, requiresAttention) ---
await openMenu("wks_fe378dca690ced20");
let items = await menuItems();
const byLabel = (l) => items.find((i) => i.label === l);
check("A.items", ["Отметить как прочитанное", "Остановить", "Скрыть проект", "Архивировать"].every((l) => byLabel(l)), items.map((i) => i.label));
check("A.readEnabled_whenUnread", byLabel("Отметить как прочитанное")?.disabled === false);
check("A.stopDisabled_whenNotRunning", byLabel("Остановить")?.disabled === true);
check("A.hideEnabled_withProject", byLabel("Скрыть проект")?.disabled === false);
await clickItem("Отметить как прочитанное");
const a6 = await store(() => window.__wsStore.agents.find((a) => a.id === "agt_wks_fe378dca690ced20"));
check("A.clearAttention_effect", a6.requiresAttention === false, { requiresAttention: a6.requiresAttention });
await openMenu("wks_fe378dca690ced20");
items = await menuItems();
check("A.readDisabled_afterClear", byLabel("Отметить как прочитанное")?.disabled === true);
await page.keyboard.press("Escape");
await page.waitForTimeout(100);

// --- B. Stop on a running agent: wks_aef7… (agent idx 0: running) ---
await openMenu("wks_aef71e41c45bd497");
items = await menuItems();
check("B.stopEnabled_whenRunning", byLabel("Остановить")?.disabled === false);
await clickItem("Остановить");
const a0 = await store(() => window.__wsStore.agents.find((a) => a.id === "agt_wks_aef71e41c45bd497"));
check("B.cancel_effect", a0.status === "idle", { status: a0.status });
const log = await store(() => window.__wsStore.log.map((e) => (typeof e === "string" ? e : e.text ?? JSON.stringify(e))));
check("B.log_has_agent_actions", log.some((l) => String(l).includes("clearAttention agt_wks_fe378")) && log.some((l) => String(l).includes("cancel agt_wks_aef71")), log.slice(-4));

// --- C. Hide project PaseoPlugins from a row's menu ---
const before = await rows();
check("C.paseoPlugins_present_before", ["wks_fe378dca690ced20", "wks_7a7516914f231c5a", "wks_demo_error"].every((id) => before.includes(`ws-${id}`)), before.length);
await openMenu("wks_7a7516914f231c5a");
await clickItem("Скрыть проект");
await page.waitForTimeout(200);
const hidden = await store(() => window.__wsStore.hiddenProjects);
check("C.saved_hidden", hidden.includes("project:PaseoPlugins"), hidden); // project.key is "kind:id"
const after = await rows();
check("C.paseoPlugins_rows_gone", ["wks_fe378dca690ced20", "wks_demo_error"].every((id) => !after.includes(`ws-${id}`)), after.length);
check("C.pinned_session_still_listed", after.includes("ws-wks_7a7516914f231c5a"), after); // Pinned is a separate, explicit container
const headers = await page.$$eval('[aria-label^="Collapse "], [aria-label^="Expand "]', (els) => els.map((e) => e.getAttribute("aria-label")));
check("C.header_gone", !headers.some((h) => h.includes("PaseoPlugins")), headers);
check("C.others_kept", after.includes("ws-wks_aef71e41c45bd497") && after.includes("ws-wks_10c473ebbc3b2386"), after.length);

// --- F. A pinned session of a hidden project stays listed; "hide" is already done for it ---
await openMenu("wks_7a7516914f231c5a");
items = await menuItems();
check("F.hideDisabled_alreadyHidden", byLabel("Скрыть проект")?.disabled === true, items.map((i) => `${i.label}${i.disabled ? "(off)" : ""}`));
await page.keyboard.press("Escape");
await page.waitForTimeout(100);
const hiddenOnce = await store(() => window.__wsStore.hiddenProjects);
check("F.no_duplicate_key", hiddenOnce.filter((k) => k === "project:PaseoPlugins").length === 1, hiddenOnce);

// --- D. Restore in Manage sections ---
await page.click("#toggle-screen");
const sw = page.locator('[role="switch"][aria-label="PaseoPlugins"]');
await sw.waitFor({ timeout: 3000 });
check("D.switch_off_while_hidden", (await sw.getAttribute("aria-checked")) === "false");
await sw.click();
await page.waitForTimeout(200);
const hidden2 = await store(() => window.__wsStore.hiddenProjects);
check("D.unhidden_saved", !hidden2.includes("PaseoPlugins"), hidden2);
check("D.switch_on_after", (await sw.getAttribute("aria-checked")) === "true");
const switches = await page.$$eval('[role="switch"]', (els) => els.map((e) => e.getAttribute("aria-label")));
check("D.all_projects_listed", ["admin", "PaseoPlugins", "CogmindTheme", "agent-loop-tryOut"].every((p) => switches.includes(p)), switches);
await page.click("#toggle-screen");
await page.waitForSelector('[data-testid="ws-wks_7a7516914f231c5a"]', { timeout: 3000 });
const restored = await rows();
check("D.rows_back", ["wks_fe378dca690ced20", "wks_7a7516914f231c5a", "wks_demo_error"].every((id) => restored.includes(`ws-${id}`)), restored.length);

// --- E. A workspace without a project cannot hide anything (the harness's own "+" flow) ---
const bareId = await page.evaluate(() => window.__addBareWorkspace());
await page.waitForSelector(`[data-testid="ws-${bareId}"]`, { timeout: 3000 });
const hasBare = (await rows()).includes(`ws-${bareId}`);
check("E.bare_row_visible", hasBare);
if (hasBare) {
  await openMenu(bareId);
  items = await menuItems();
  check("E.hideDisabled_noProject", byLabel("Скрыть проект")?.disabled === true, items.map((i) => `${i.label}${i.disabled ? "(off)" : ""}`));
  await page.keyboard.press("Escape");
}

// --- G. Project header markers: aggregate of every session of the project, marker between icon and name ---
// Independent ranking written here on purpose (problem > running > finished > read-problem > read).
const LABEL = { running: "Running", finished: "Unread answer", problem: "Needs attention", "read-problem": "Read, had an error", read: "Read" };
const RANK = { problem: 0, running: 1, finished: 2, "read-problem": 3, read: 4 };
const expectedAll = await store(() => {
  const s = window.__wsStore;
  const att = (a) => {
    if (a.status === "running" || a.status === "initializing") return "running";
    const problem = a.status === "error" || (a.attentionReason != null && a.attentionReason !== "finished");
    if (a.requiresAttention) return problem ? "problem" : "finished";
    return problem ? "read-problem" : "read";
  };
  const out = {};
  for (const name of ["admin", "PaseoPlugins", "CogmindTheme", "agent-loop-tryOut"]) {
    const keys = new Set(s.workspaces.filter((w) => w.projectKey === name).map((w) => w.ref.key));
    const states = [];
    for (const a of s.agents) if (keys.has(a.workspace.key)) { keys.delete(a.workspace.key); states.push(att(a)); }
    out[name] = states.length ? states.reduce((b, x) => (RANK[x] < RANK[b] ? x : b), "read") : "read";
  }
  return out;
});
const markerIn = (name) => page.evaluate((n) => {
  const labels = ["Running", "Unread answer", "Needs attention", "Read, had an error", "Read"];
  const btn = [...document.querySelectorAll(`button[aria-label^="Collapse ${n}"], button[aria-label^="Expand ${n}"]`)][0];
  if (!btn) return { missing: true };
  const kids = [...btn.children];
  const idx = kids.findIndex((k) => labels.includes(k.getAttribute("aria-label")));
  if (idx < 0) return { none: true, kids: kids.map((k) => k.tagName + ":" + k.getAttribute("aria-label")) };
  const texts = kids.map((k) => k.textContent.trim());
  return { label: kids[idx].getAttribute("aria-label"), before: idx, total: kids.length, last: texts[texts.length - 1], chevron: texts.some((t) => t === "▸" || t === "▾"), expanded: btn.getAttribute("aria-expanded") };
}, name);
const G = {};
for (const name of Object.keys(expectedAll)) {
  const m = await markerIn(name);
  G[name] = { expected: expectedAll[name], got: m };
  check(`G.marker.${name}`, m.label === LABEL[expectedAll[name]], { expected: LABEL[expectedAll[name]], got: m });
  check(`G.position.${name}`, m.before === 0 && m.total === 3 && m.last === name && !m.chevron && m.expanded === "true", m);
}
R.G = G;
// Explicit sequence on PaseoPlugins through the demo agent (its session): after step A the project
// is "Unread answer" (demo agent finished, wks_fe37 read-problem); problem -> Needs attention; read -> read-problem.
const pp = async () => (await markerIn("PaseoPlugins")).label;
check("G.seq.unread", (await pp()) === "Unread answer", await pp());
await page.click("#demo-problem"); await page.waitForTimeout(120);
check("G.seq.problem", (await pp()) === "Needs attention", await pp());
await page.click("#demo-running"); await page.waitForTimeout(120);
check("G.seq.running", (await pp()) === "Running", await pp());
// problem outranks running: give wks_fe37 its unread error back (a demo click emits the change).
await page.evaluate(() => { window.__wsStore.agents.find((a) => a.id === "agt_wks_fe378dca690ced20").requiresAttention = true; });
await page.click("#demo-running"); await page.waitForTimeout(120);
check("G.seq.problem_outranks_running", (await pp()) === "Needs attention", await pp());
await page.evaluate(() => { window.__wsStore.agents.find((a) => a.id === "agt_wks_fe378dca690ced20").requiresAttention = false; });
await page.click("#demo-running"); await page.waitForTimeout(120);
check("G.seq.back_to_running", (await pp()) === "Running", await pp());
await page.click("#demo-read"); await page.waitForTimeout(120);
check("G.seq.read_problem", (await pp()) === "Read, had an error", await pp());
// The "No project" heading has no marker.
check("G.noproject_no_marker", !(await page.$$eval('[role="heading"]', (els) => els.some((e) => e.textContent.trim() === "No project" && e.querySelector('[aria-label]')))));

await browser.close();
console.log(JSON.stringify({ pass: fail.length === 0, failed: fail, R }, null, 2));
process.exit(fail.length === 0 ? 0 : 1);

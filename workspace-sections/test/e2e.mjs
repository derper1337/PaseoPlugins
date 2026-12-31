// DOM-level regression of the workspace-sections harness — no browser and no system libraries.
// Renders the built bundle (test/dist/bundle.js) in jsdom and drives it with real DOM events, so
// it checks structure, state and behaviour; it cannot check layout (use test/e2e.browser.mjs then).
//
//   node test/build.mjs && node test/e2e.mjs
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const bundle = fs.readFileSync(new URL("./dist/bundle.js", import.meta.url), "utf8");
const R = {};
const fail = [];
const check = (name, ok, detail) => {
  R[name] = detail === undefined ? ok : { ok, detail };
  if (!ok) fail.push(name);
};

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (e) => errors.push("jsdomError: " + (e.detail?.message ?? e.message)));
virtualConsole.on("error", (...args) => errors.push("console.error: " + args.map(String).join(" ").slice(0, 300)));

const dom = new JSDOM(html, {
  url: "http://127.0.0.1:8123/",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse(window) {
    window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
    window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    window.scrollTo = () => {};
    // jsdom has no TouchEvent; RNW's responder system reads touches off the native event.
    window.Touch = class { constructor(init) { Object.assign(this, init); } };
    window.TouchEvent = class TouchEvent extends window.Event {
      constructor(type, init = {}) {
        super(type, { bubbles: true, cancelable: true });
        this.touches = init.touches ?? [];
        this.changedTouches = init.changedTouches ?? [];
        this.targetTouches = init.touches ?? [];
      }
    };
  },
});
const { window } = dom;
const { document } = window;
window.eval(bundle);

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(fn, timeout = 3000) {
  const t0 = Date.now();
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error("timeout waiting for " + fn.toString().slice(0, 80));
    await tick(20);
  }
}
// Real clicks carry detail >= 1 (0 is keyboard / programmatic); mousedown carries buttons = 1.
const fire = (el, type, init = {}) =>
  el.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === "mousedown" ? 1 : 0, detail: type === "click" ? 1 : 0, clientX: 5, clientY: 5, ...init }));
/** The sequence a real left click produces; RNW 0.22's responder system listens to mouse events, not pointer events. */
const press = (el) => {
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) fire(el, type);
  return tick();
};
const escape = () => {
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return tick();
};
const store = (fn) => fn(window.__wsStore);
const rows = () => [...document.querySelectorAll('[data-testid^="ws-"]')].map((e) => e.getAttribute("data-testid"));
const menuItems = () => [...document.querySelectorAll('[role="menuitem"]')].map((e) => ({ label: e.textContent.trim(), disabled: e.getAttribute("aria-disabled") === "true" }));
const byLabel = (items, label) => items.find((i) => i.label === label);
async function openMenu(id) {
  const row = await waitFor(() => document.querySelector(`[data-testid="ws-${id}"]`));
  fire(row, "contextmenu", { button: 2 });
  await waitFor(() => document.querySelector('[role="menuitem"]'));
  return tick();
}
async function clickItem(label) {
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent.trim() === label);
  if (!item) throw new Error("no menu item " + label);
  await press(item);
}
const logTail = () => store((s) => s.log.slice(-4).map((e) => (typeof e === "string" ? e : e.text ?? JSON.stringify(e))));

await waitFor(() => document.querySelector('[data-testid="ws-wks_fe378dca690ced20"]'));

// --- A. Menu state depends on the agent: wks_fe37… (agent idx 6: closed, requiresAttention) ---
await openMenu("wks_fe378dca690ced20");
let items = menuItems();
check("A.items", ["Переименовать", "Закрепить", "Отметить как прочитанное", "Остановить", "Скрыть проект", "Архивировать"].every((l) => byLabel(items, l)), items.map((i) => i.label));
check("A.readEnabled_whenUnread", byLabel(items, "Отметить как прочитанное")?.disabled === false);
check("A.stopDisabled_whenNotRunning", byLabel(items, "Остановить")?.disabled === true);
check("A.hideEnabled_withProject", byLabel(items, "Скрыть проект")?.disabled === false);
await clickItem("Отметить как прочитанное");
const a6 = store((s) => s.agents.find((a) => a.id === "agt_wks_fe378dca690ced20"));
check("A.clearAttention_effect", a6.requiresAttention === false, { requiresAttention: a6.requiresAttention });
await openMenu("wks_fe378dca690ced20");
check("A.readDisabled_afterClear", byLabel(menuItems(), "Отметить как прочитанное")?.disabled === true);
await escape();
check("A.escape_closes_menu", menuItems().length === 0, menuItems().length);

// --- B. Stop on a running agent: wks_aef7… (agent idx 0: running) ---
await openMenu("wks_aef71e41c45bd497");
check("B.stopEnabled_whenRunning", byLabel(menuItems(), "Остановить")?.disabled === false);
await clickItem("Остановить");
const a0 = store((s) => s.agents.find((a) => a.id === "agt_wks_aef71e41c45bd497"));
check("B.cancel_effect", a0.status === "idle", { status: a0.status });
const log = logTail();
check("B.log_has_agent_actions", log.some((l) => String(l).includes("clearAttention agt_wks_fe378")) && log.some((l) => String(l).includes("cancel agt_wks_aef71")), log);

// --- C. Hide project PaseoPlugins from a row's menu ---
const before = rows();
check("C.paseoPlugins_present_before", ["wks_fe378dca690ced20", "wks_7a7516914f231c5a", "wks_demo_error"].every((id) => before.includes(`ws-${id}`)), before.length);
await openMenu("wks_7a7516914f231c5a");
await clickItem("Скрыть проект");
await tick(60);
const hidden = store((s) => s.hiddenProjects);
check("C.saved_hidden", hidden.includes("project:PaseoPlugins"), hidden); // project.key is "kind:id"
const after = rows();
check("C.paseoPlugins_rows_gone", ["wks_fe378dca690ced20", "wks_demo_error"].every((id) => !after.includes(`ws-${id}`)), after.length);
check("C.pinned_session_still_listed", after.includes("ws-wks_7a7516914f231c5a"), after); // Pinned is a separate, explicit container
const headers = () => [...document.querySelectorAll('[aria-label^="Collapse "], [aria-label^="Expand "]')].map((e) => e.getAttribute("aria-label"));
check("C.header_gone", !headers().some((h) => h.includes("PaseoPlugins")), headers());
check("C.others_kept", after.includes("ws-wks_aef71e41c45bd497") && after.includes("ws-wks_10c473ebbc3b2386"), after.length);

// --- F. A pinned session of a hidden project stays listed; "hide" is already done for it ---
await openMenu("wks_7a7516914f231c5a");
check("F.hideDisabled_alreadyHidden", byLabel(menuItems(), "Скрыть проект")?.disabled === true, menuItems().map((i) => `${i.label}${i.disabled ? "(off)" : ""}`));
await escape();
const hiddenOnce = store((s) => s.hiddenProjects);
check("F.no_duplicate_key", hiddenOnce.filter((k) => k === "project:PaseoPlugins").length === 1, hiddenOnce);

// --- D. Restore in Manage sections ---
await press(document.querySelector("#toggle-screen"));
const sw = await waitFor(() => document.querySelector('[role="switch"][aria-label="PaseoPlugins"]'));
check("D.switch_off_while_hidden", sw.getAttribute("aria-checked") === "false", sw.getAttribute("aria-checked"));
await press(sw);
check("D.unhidden_saved", !store((s) => s.hiddenProjects).includes("project:PaseoPlugins"), store((s) => s.hiddenProjects));
check("D.switch_on_after", sw.getAttribute("aria-checked") === "true", sw.getAttribute("aria-checked"));
const switches = [...document.querySelectorAll('[role="switch"]')].map((e) => e.getAttribute("aria-label"));
check("D.all_projects_listed", ["admin", "PaseoPlugins", "CogmindTheme", "agent-loop-tryOut"].every((p) => switches.includes(p)), switches);
await press(document.querySelector("#toggle-screen"));
await waitFor(() => document.querySelector('[data-testid="ws-wks_7a7516914f231c5a"]'));
const restored = rows();
check("D.rows_back", ["wks_fe378dca690ced20", "wks_7a7516914f231c5a", "wks_demo_error"].every((id) => restored.includes(`ws-${id}`)), restored.length);

// --- E. A workspace without a project cannot hide anything (the harness's own "+" flow) ---
const bareId = window.__addBareWorkspace();
await waitFor(() => document.querySelector(`[data-testid="ws-${bareId}"]`));
await openMenu(bareId);
items = menuItems();
check("E.hideDisabled_noProject", byLabel(items, "Скрыть проект")?.disabled === true, items.map((i) => `${i.label}${i.disabled ? "(off)" : ""}`));
await escape();

// --- G. Project header markers: aggregate of every session of the project; marker sits between icon and name ---
// Independent ranking written here on purpose (problem > running > finished > read-problem > read).
const LABEL = { running: "Running", finished: "Unread answer", problem: "Needs attention", "read-problem": "Read, had an error", read: "Read" };
const RANK = { problem: 0, running: 1, finished: 2, "read-problem": 3, read: 4 };
const expectedAll = store((s) => {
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
const MARKER_LABELS = Object.values(LABEL);
const markerIn = (name) => {
  const btn = [...document.querySelectorAll(`button[aria-label^="Collapse ${name}"], button[aria-label^="Expand ${name}"]`)][0];
  if (!btn) return { missing: true };
  const kids = [...btn.children];
  const idx = kids.findIndex((k) => MARKER_LABELS.includes(k.getAttribute("aria-label")));
  const texts = kids.map((k) => k.textContent.trim());
  if (idx < 0) return { none: true, kids: kids.map((k) => k.tagName + "[" + (k.getAttribute("aria-label") ?? "") + "]") };
  return { label: kids[idx].getAttribute("aria-label"), before: idx, total: kids.length, last: texts[texts.length - 1], chevron: texts.some((t) => t === "▸" || t === "▾"), expanded: btn.getAttribute("aria-expanded") };
};
const G = {};
for (const name of Object.keys(expectedAll)) {
  const m = markerIn(name);
  G[name] = { expected: expectedAll[name], got: m };
  check(`G.marker.${name}`, m.label === LABEL[expectedAll[name]], { expected: LABEL[expectedAll[name]], got: m });
  // The triangle is the first child, the old chevron is gone, the name is still last, and the header reports aria-expanded.
  check(`G.position.${name}`, m.before === 0 && m.total === 3 && m.last === name && !m.chevron && m.expanded === "true", m);
}
R._projectMarkers = G;
// Every header of a project split across dividers shows the same, project-wide state.
check("G.split_project_same_state", new Set([...document.querySelectorAll('button[aria-label^="Collapse admin"]')].map((b) => {
  const k = [...b.children].find((c) => MARKER_LABELS.includes(c.getAttribute("aria-label")));
  return k?.getAttribute("aria-label");
})).size === 1, markerIn("admin"));
// Sequence on PaseoPlugins through the demo agent's session: after step A the project is "Unread answer"
// (demo agent finished, wks_fe37 read-problem) → problem → running → problem outranks running → read-problem.
const pp = async () => (await tick(40), markerIn("PaseoPlugins")).label;
check("G.seq.unread", (await pp()) === "Unread answer", await pp());
await press(document.querySelector("#demo-problem"));
check("G.seq.problem", (await pp()) === "Needs attention", await pp());
await press(document.querySelector("#demo-running"));
check("G.seq.running", (await pp()) === "Running", await pp());
store((s) => { s.agents.find((a) => a.id === "agt_wks_fe378dca690ced20").requiresAttention = true; });
await press(document.querySelector("#demo-running")); // emits the change
check("G.seq.problem_outranks_running", (await pp()) === "Needs attention", await pp());
store((s) => { s.agents.find((a) => a.id === "agt_wks_fe378dca690ced20").requiresAttention = false; });
await press(document.querySelector("#demo-running"));
check("G.seq.back_to_running", (await pp()) === "Running", await pp());
await press(document.querySelector("#demo-read"));
check("G.seq.read_problem", (await pp()) === "Read, had an error", await pp());
// The triangle is one solid glyph (CSS border triangle in the squares' colours): no outline icon, no animated layers.
{
  const m = await waitFor(() => document.querySelector('button[aria-label^="Collapse CogmindTheme"] [aria-label="Running"]'));
  const fills = [...m.querySelectorAll("div")].filter((d) => {
    const w = parseFloat(d.style.borderBottomWidth);
    return w > 0 && d.style.borderBottomColor && d.style.borderBottomColor !== "transparent" && d.style.width === "0px";
  });
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`; };
  check("G.filled.running", fills.length === 1 && fills[0].style.borderBottomColor === rgb("#4fa3ff"), fills.map((d) => `${d.style.borderBottomWidth} ${d.style.borderBottomColor}`));
}
// The triangle is the disclosure control: pressing the header collapses (aria-expanded=false, label "Expand"), pressing again restores.
{
  const btn = () => [...document.querySelectorAll('button[aria-label^="Collapse CogmindTheme"], button[aria-label^="Expand CogmindTheme"]')][0];
  await press(btn()); await tick(220);
  check("G.toggle.collapse", btn().getAttribute("aria-expanded") === "false" && btn().getAttribute("aria-label") === "Expand CogmindTheme", { expanded: btn().getAttribute("aria-expanded"), label: btn().getAttribute("aria-label") });
  check("G.toggle.status_kept_when_collapsed", markerIn("CogmindTheme").label === "Running", markerIn("CogmindTheme"));
  await press(btn()); await tick(220);
  check("G.toggle.expand", btn().getAttribute("aria-expanded") === "true" && btn().getAttribute("aria-label") === "Collapse CogmindTheme", { expanded: btn().getAttribute("aria-expanded"), label: btn().getAttribute("aria-label") });
}
// "No project" is not a project: no marker there.
check("G.noproject_no_marker", ![...document.querySelectorAll('[role="heading"]')].some((e) => e.textContent.trim() === "No project" && e.querySelector('[aria-label]')));
// The bare "+" workspace has no agent: it does not change the project-less heading and the rows keep their own markers.
check("G.rows_keep_markers", [...document.querySelectorAll('[data-testid="ws-wks_fe378dca690ced20"] [aria-label]')].some((e) => MARKER_LABELS.includes(e.getAttribute("aria-label"))), "row marker");

// --- T. Press arbitration: tap opens exactly once; long press opens the menu and never the session ---
const opens = (id) => store((s) => s.log.filter((e) => String(e) === `openWorkspace ${id}`).length);
const ROW = "wks_8dc417a72fffe727"; // admin, not pinned, in no divider
const rowEl = () => document.querySelector(`[data-testid="ws-${ROW}"]`);
const inside = (el) => el.querySelector('[aria-label]') ?? el; // the marker / label node: where a finger lands
const touchAt = (x, y) => new window.Touch({ identifier: 1, target: inside(rowEl()), clientX: x, clientY: y, pageX: x, pageY: y, timestamp: Date.now() });
// Everything a finger produces targets the node under it (inside the Pressable), as in a browser.
const touch = (type, t) => inside(rowEl()).dispatchEvent(new window.TouchEvent(type, { touches: type === "touchend" ? [] : [t], changedTouches: [t] }));
const pointerDown = (pointerType) => { const ev = new window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientX: 120, clientY: 140 }); Object.defineProperty(ev, "pointerType", { value: pointerType }); inside(rowEl()).dispatchEvent(ev); };
/** What a browser emits after a finger leaves: the compatibility mouse events and the click (detail 1). */
const compat = () => { for (const type of ["mousedown", "mouseup", "click"]) fire(inside(rowEl()), type, { clientX: 120, clientY: 140 }); return tick(60); };
const touchTap = async () => { const t = touchAt(120, 140); pointerDown("touch"); touch("touchstart", t); touch("touchend", t); await compat(); };
// A long press as a person makes it: the browser's contextmenu arrives at ~500 ms and the finger
// goes up as soon as the menu shows — about 530 ms after touchstart, inside the drag controller's
// 600 ms tap window. That is exactly the release that used to open the session under the menu.
const touchLongPress = async (contextmenu, ms) => {
  const t = touchAt(120, 140); pointerDown("touch"); touch("touchstart", t);
  await tick(ms);
  if (contextmenu) fire(inside(rowEl()), "contextmenu", { button: 0, clientX: 120, clientY: 140 }); // Android / desktop touch emulation
  await tick(30);
  touch("touchend", t); await compat();
};
const menuOpen = () => document.querySelectorAll('[role="menuitem"]').length > 0;
const menuTop = () => document.querySelector('[role="menuitem"]')?.parentElement?.style.top;

// Desktop, wide layout (the drag responder owns the gesture).
let opened = opens(ROW);
await press(inside(rowEl())); await tick(60);
check("T.click_opens_once", opens(ROW) === opened + 1, { opened, now: opens(ROW) });
fire(rowEl(), "contextmenu", { button: 2, clientX: 60, clientY: 100 }); await tick(60);
check("T.rightclick_menu_no_open", menuOpen() && opens(ROW) === opened + 1, { menu: menuOpen(), opens: opens(ROW) });
await escape();
opened = opens(ROW);
inside(rowEl()).dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
inside(rowEl()).dispatchEvent(new window.KeyboardEvent("keyup", { key: "Enter", bubbles: true })); await tick(60);
check("T.keyboard_opens_once", opens(ROW) === opened + 1, { opened, now: opens(ROW) });

// Touch, wide layout: the Pressable never gets the responder, so RNW's own long-press timer never runs.
opened = opens(ROW);
await touchTap();
check("T.touch_tap_opens_once", opens(ROW) === opened + 1 && !menuOpen(), { opens: opens(ROW) - opened, menu: menuOpen() });
opened = opens(ROW);
await touchLongPress(true, 500);
check("T.touch_longpress_menu_only", menuOpen() && opens(ROW) === opened, { menu: menuOpen(), opens: opens(ROW) - opened, menuTop: menuTop() });
check("T.longpress_menu_at_finger", menuTop() === "140px", menuTop());
await escape(); await tick(40);
opened = opens(ROW);
await touchTap();
check("T.tap_after_longpress_opens_once", opens(ROW) === opened + 1, { opened, now: opens(ROW) });

// Compact (phone) layout: the Pressable owns the gesture; RNW's long-press timer is the only path (iOS emits no contextmenu).
await press(document.querySelector("#toggle-compact")); await tick(60);
opened = opens(ROW);
await touchTap();
check("T.compact_touch_tap_opens_once", opens(ROW) === opened + 1 && !menuOpen(), { opens: opens(ROW) - opened, menu: menuOpen() });
opened = opens(ROW);
await touchLongPress(false, 650);
check("T.compact_longpress_menu_only", menuOpen() && opens(ROW) === opened, { menu: menuOpen(), opens: opens(ROW) - opened });
check("T.compact_longpress_menu_at_finger", menuTop() === "140px", menuTop());
await escape(); await tick(40);
opened = opens(ROW);
await press(inside(rowEl())); await tick(60);
check("T.compact_click_opens_once", opens(ROW) === opened + 1, { opened, now: opens(ROW) });
opened = opens(ROW);
await touchLongPress(true, 500); // Android: both the DOM listener and RNW's timer fire
check("T.compact_android_longpress_menu_only", menuOpen() && opens(ROW) === opened, { menu: menuOpen(), opens: opens(ROW) - opened, menuTop: menuTop() });
await escape();
await press(document.querySelector("#toggle-compact")); await tick(60);
// Headers toggle exactly once per tap in both layouts (a double fire would flip back).
const projectHeader = () => [...document.querySelectorAll('button[aria-label^="Collapse CogmindTheme"], button[aria-label^="Expand CogmindTheme"]')][0];
const divider = () => document.querySelector('[data-testid="divider-WSL-virtual-space"]');
const expanded = (el) => el?.getAttribute("aria-expanded");
// wide layout, desktop click
if (expanded(projectHeader()) !== "true") { await press(projectHeader()); await tick(220); }
await press(projectHeader()); await tick(220);
check("T.header_click_toggles_once", expanded(projectHeader()) === "false", expanded(projectHeader()));
await press(projectHeader()); await tick(220);
if (expanded(divider()) !== "true") { await press(divider()); await tick(80); }
await press(divider()); await tick(80);
check("T.divider_click_toggles_once", expanded(divider()) === "false", expanded(divider()));
await press(divider()); await tick(80);
// compact, touch tap
await press(document.querySelector("#toggle-compact")); await tick(60);
await touchTapOn(projectHeader()); await tick(220);
check("T.compact_header_tap_toggles_once", expanded(projectHeader()) === "false", expanded(projectHeader()));
await touchTapOn(projectHeader()); await tick(220);
await touchTapOn(divider()); await tick(80);
check("T.compact_divider_tap_toggles_once", expanded(divider()) === "false", expanded(divider()));
await touchTapOn(divider()); await tick(80);
await press(document.querySelector("#toggle-compact")); await tick(60);
function touchTapOn(el) {
  const target = el.querySelector('[aria-label]:not([aria-label^="Collapse"]):not([aria-label^="Expand"]):not([aria-label^="Toggle"])') ?? el.firstElementChild;
  const t = new window.Touch({ identifier: 1, target, clientX: 60, clientY: 60, pageX: 60, pageY: 60, timestamp: Date.now() });
  target.dispatchEvent(new window.TouchEvent("touchstart", { touches: [t], changedTouches: [t] }));
  target.dispatchEvent(new window.TouchEvent("touchend", { touches: [], changedTouches: [t] }));
  for (const type of ["mousedown", "mouseup", "click"]) fire(target, type, { clientX: 60, clientY: 60 });
  return tick(60);
}
// Long-press must not start a text selection: the row's press target opts out of selection.
check("T.row_no_text_selection", rowEl().firstElementChild.style.userSelect === "none", rowEl().firstElementChild.style.userSelect);

check("H.no_page_errors", errors.length === 0, errors.slice(0, 5));

window.close();
console.log(JSON.stringify({ pass: fail.length === 0, failed: fail, R }, null, 2));
process.exit(fail.length === 0 ? 0 : 1);

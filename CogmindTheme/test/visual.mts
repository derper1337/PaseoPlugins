// Visual harness: loads the real Paseo web app in headless chromium, applies
// exactly the CSS the plugin ships, reproduces the plugin's band insertion,
// and asserts the critical outcomes. Run: npm run test:visual
//
// Requires the playwright chromium downloaded once:
//   npx playwright-core install chromium-headless-shell
// and system libs; on this WSL they are extracted to ../../libs (no sudo):
//   LD_LIBRARY_PATH=$PWD/../../libs/usr/lib/x86_64-linux-gnu npm run test:visual
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { buildCogmindCss, COGMIND_DEFAULTS } from "../shared/cogmind-css.ts";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://127.0.0.1:6767/", { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(3000);

// Open a session so the chat transcript actually exists (the real usage
// state; this is where the sticky-band regression used to bite).
await page.evaluate(() => {
  const rows = [...document.querySelectorAll("body *")].filter(
    (e) => e.children.length === 0 && /Explore pi internals|Summarize running/i.test(e.textContent ?? ""),
  );
  rows[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(3000);

const full = buildCogmindCss({ ...COGMIND_DEFAULTS });
await page.addStyleTag({ content: full });

// 1. Injected stylesheet is live: fonts and corners applied.
const fontApplied = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
assert.ok(fontApplied.includes("Cogmind Mono"), `font-family not applied: ${fontApplied}`);

const radiusKilled = await page.evaluate(() => {
  const el = document.querySelector<HTMLElement>("button");
  return el ? getComputedStyle(el).borderRadius : "n/a";
});
assert.equal(radiusKilled.replace(/px$/, ""), "0", `border-radius survived: ${radiusKilled}`);

// 2. REGRESSION: band insertion must not change layout anywhere.
//    Mirrors the plugin's insertion: fixed body-level sibling, host raised.
const layout = await page.evaluate(() => {
  const measure = () => {
    const m: Record<string, string> = {};
    m.docHeight = String(document.documentElement.scrollHeight);
    for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
      const r = el.getBoundingClientRect();
      if (r.height > 100 && r.width > 100) {
        m[`${el.tagName}@${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`] = "1";
      }
    }
    return m;
  };
  return { before: measure(), measureRef: null as null | (() => Record<string, string>) };
});

// insert overlay + band the way the plugin does
await page.evaluate(() => {
  const overlay = document.createElement("div");
  overlay.id = "cogmind-crt-overlay";
  document.body.appendChild(overlay);

  // find the chat transcript scroller like the plugin does
  let target: HTMLElement | null = null;
  for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
    const cs = getComputedStyle(el);
    if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 40 && el.clientHeight > 200) {
      const r = el.getBoundingClientRect();
      if (r.width > 200) { target = el; break; }
    }
  }
  if (!target) target = document.body;
  const r = target.getBoundingClientRect();
  target.setAttribute("data-cogmind-crt-bandhost", "1");
  const band = document.createElement("div");
  band.setAttribute("data-cogmind-crt-band", "");
  band.style.cssText = `position:fixed;top:${Math.round(r.y)}px;left:${Math.round(r.x)}px;width:${Math.round(r.width)}px;height:${Math.round(r.height)}px;pointer-events:none;z-index:0;overflow:hidden;`;
  document.body.appendChild(band);
}, full);

const after = await page.evaluate(() => {
  const m: Record<string, string> = {};
  m.docHeight = String(document.documentElement.scrollHeight);
  for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
    if (el.hasAttribute("data-cogmind-crt-band") || el.id === "cogmind-crt-overlay") continue;
    const r = el.getBoundingClientRect();
    if (r.height > 100 && r.width > 100) {
      m[`${el.tagName}@${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`] = "1";
    }
  }
  return m;
});

const beforeKeys = Object.keys(layout.before).filter((k) => k !== "docHeight");
const afterKeys = Object.keys(after).filter((k) => k !== "docHeight");
assert.equal(
  layout.before.docHeight,
  after.docHeight,
  `document height changed: ${layout.before.docHeight} -> ${after.docHeight}`,
);
const moved = beforeKeys.filter((k) => !afterKeys.includes(k));
assert.equal(moved.length, 0, `layout changed after band insertion: ${moved.slice(0, 5).join("; ")}`);

// 3. Band is behind its host: host z 1, band z 0.
const layering = await page.evaluate(() => {
  const host = document.querySelector("[data-cogmind-crt-bandhost]") as HTMLElement | null;
  const band = document.querySelector("[data-cogmind-crt-band]") as HTMLElement | null;
  if (!host || !band) return null;
  return {
    hostZ: getComputedStyle(host).zIndex,
    bandZ: getComputedStyle(band).zIndex,
    bandPointerEvents: getComputedStyle(band).pointerEvents,
  };
});
console.log("layering:", layering);
assert.equal(layering?.hostZ, "1");
assert.equal(layering?.bandZ, "0");
assert.equal(layering?.bandPointerEvents, "none", "band must not intercept clicks");

// 4. REGRESSION: the scroll-button marker must land ONLY on the real
//    "Scroll to bottom" button. The composer's attachment / model / thinking
//    buttons share the same chevron glyph and were once dragged to the corner.
const scrollGuard = await page.evaluate(() => {
  const SCROLL_LABEL_RE = /^(scroll to bottom|scroll to latest|промотать вниз|прокрутить вниз|к последнему сообщению|в (самый )?низ|в конец чата)/i;
  const marked: string[] = [];
  for (const el of Array.from(document.querySelectorAll("button[aria-label]"))) {
    const label = el.getAttribute("aria-label") || "";
    if (SCROLL_LABEL_RE.test(label.trim())) {
      el.setAttribute("data-cogmind-crt-scrollbtn", "");
      marked.push(label);
    }
  }
  const wronglyMarked = Array.from(document.querySelectorAll("[data-cogmind-crt-scrollbtn]"))
    .map((e) => e.getAttribute("aria-label") || "")
    .filter((l) => !/attachment|model|thinking|модел|вложени|модели/i.test(l) ? false : true);
  const composerIntact = ["Add attachment", "Select model", "Select thinking"]
    .map((prefix) => {
      const btn = Array.from(document.querySelectorAll("button[aria-label]")).find((b) => (b.getAttribute("aria-label") || "").startsWith(prefix));
      if (!btn) return "absent";
      return getComputedStyle(btn).position;
    });
  return { marked, wronglyMarked, composerIntact };
});
console.log("scroll guard:", scrollGuard);
assert.equal(scrollGuard.wronglyMarked.length, 0, "composer buttons must never be marked as scroll button");
assert.ok(!scrollGuard.composerIntact.includes("fixed"), "composer buttons must stay in flow");

// Screenshots for human review.
await page.screenshot({ path: "test/artifacts/with-theme.png" });
console.log("VISUAL HARNESS: all assertions passed");
await browser.close();

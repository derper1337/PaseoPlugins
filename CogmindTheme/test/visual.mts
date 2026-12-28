// Visual harness: loads the real Paseo web app in headless chromium, applies
// exactly the CSS the plugin ships, reproduces the plugin's band insertion,
// and asserts the critical outcomes. Run: npm run test:visual
//
// Requires the playwright chromium downloaded once:
//   npx playwright-core install chromium-headless-shell
// and system libs; on this WSL they are extracted to ../../libs (no sudo):
//   LD_LIBRARY_PATH=$PWD/../../libs/usr/lib/x86_64-linux-gnu npm run test:visual
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { buildCogmindCss, COGMIND_DEFAULTS } from "../shared/cogmind-css.ts";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://127.0.0.1:6767/", { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(3000);

// Approve pending plugin executions, if any: their full-screen approval
// sheet would otherwise swallow every real (hit-tested) mouse click below.
for (let i = 0; i < 4; i++) {
  const allow = await page.$('[data-testid="plugin-execution-approval-allow"]');
  if (!allow) break;
  await allow.click();
  await page.waitForTimeout(1200);
}
assert.equal(
  await page.$('[data-testid="plugin-execution-approval-allow"]'),
  null,
  "plugin approval sheet must be dismissed before interaction tests",
);

// Open a session so the chat transcript actually exists (the real usage
// state; this is where the sticky-band regression used to bite).
await page.evaluate(() => {
  const rows = [...document.querySelectorAll("button[aria-label]")].filter((e) =>
    /Разбираюсь с пасей|Review pi \+ paseo harness|Explore pi internals|Summarize running/i.test(
      e.getAttribute("aria-label") ?? "",
    ),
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
//    Mirrors the plugin's insertion: fixed body-level sibling, NO host
//    styling. Measure/insert/measure run in ONE evaluate so a live
//    streaming session cannot interleave DOM updates between snapshots.
const layoutDiff = await page.evaluate(() => {
  const measure = () => {
    const m: Record<string, string> = { docHeight: String(document.documentElement.scrollHeight) };
    for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
      const r = el.getBoundingClientRect();
      if (r.height > 100 && r.width > 100) {
        m[`${el.tagName}@${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`] = "1";
      }
    }
    return m;
  };
  const before = measure();

  const overlay = document.createElement("div");
  overlay.id = "cogmind-crt-overlay";
  document.body.appendChild(overlay);

  let target: HTMLElement | null = null;
  for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
    const cs = getComputedStyle(el);
    if (
      (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 40 &&
      el.clientHeight > 200
    ) {
      const r = el.getBoundingClientRect();
      if (r.width > 200) {
        target = el;
        break;
      }
    }
  }
  if (!target) target = document.body;
  const r = target.getBoundingClientRect();
  target.setAttribute("data-cogmind-crt-bandhost", "1");
  const band = document.createElement("div");
  band.setAttribute("data-cogmind-crt-band", "");
  band.style.cssText = `position:fixed;top:${Math.round(r.y)}px;left:${Math.round(r.x)}px;width:${Math.round(r.width)}px;height:${Math.round(r.height)}px;pointer-events:none;z-index:0;overflow:hidden;`;
  document.body.appendChild(band);

  const afterAll = measure();
  const moved: string[] = [];
  for (const k of Object.keys(before)) {
    if (k === "docHeight") continue;
    if (!afterAll[k]) moved.push(k);
  }
  return {
    beforeHeight: before.docHeight,
    afterHeight: afterAll.docHeight,
    moved: moved.slice(0, 5),
    hostPos: getComputedStyle(target).position,
    hostZ: getComputedStyle(target).zIndex,
    bandPe: getComputedStyle(band).pointerEvents,
  };
});
console.log(
  "layout + layering:",
  JSON.stringify({ h: `${layoutDiff.beforeHeight}->${layoutDiff.afterHeight}`, moved: layoutDiff.moved.length, hostZ: layoutDiff.hostZ, hostPos: layoutDiff.hostPos, bandPe: layoutDiff.bandPe }),
);
assert.equal(layoutDiff.beforeHeight, layoutDiff.afterHeight, "document height changed after band insertion");
assert.equal(layoutDiff.moved.length, 0, `layout changed after band insertion: ${layoutDiff.moved.join("; ")}`);
assert.notEqual(layoutDiff.hostZ, "1", "band host must NOT be raised to z-index 1 (breaks scroll button)");
assert.equal(layoutDiff.bandPe, "none", "band must not intercept clicks");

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
  const composerIntact = ["Add attachment", "Select model", "Select thinking"].map((prefix) => {
    const btn = Array.from(document.querySelectorAll("button[aria-label]")).find((b) =>
      (b.getAttribute("aria-label") || "").startsWith(prefix),
    );
    if (!btn) return "absent";
    return getComputedStyle(btn).position;
  });
  return { marked, composerIntact };
});
console.log("scroll guard:", scrollGuard);
assert.ok(!scrollGuard.composerIntact.includes("fixed"), "composer buttons must stay in flow");

// 5. REGRESSION (real click): with the plugin CSS active, the app's own
//    scroll-to-bottom button must actually receive hit-tested clicks and
//    scroll the transcript to the end. This is the exact interaction the
//    band-host z-raise used to break.
const findTranscript = () =>
  page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
      const cs = getComputedStyle(el);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
        el.clientHeight > 300 &&
        el.scrollHeight > el.clientHeight + 100
      ) {
        const r = el.getBoundingClientRect();
        if (r.width > 400 && el.querySelector('[data-testid="user-message"]')) {
          return {
            cx: r.x + r.width / 2,
            cy: r.y + r.height / 2,
            scrollTop: Math.round(el.scrollTop),
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          };
        }
      }
    }
    return null;
  });

const sc0 = await findTranscript();
assert.ok(sc0, "transcript scroller with user messages must exist");
await page.mouse.move(sc0.cx, sc0.cy);
for (let i = 0; i < 25; i++) {
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(30);
}
await page.waitForTimeout(1000);
const scrolledUp = await findTranscript();
assert.ok(scrolledUp && scrolledUp.scrollTop < 50, `transcript did not scroll up: ${scrolledUp?.scrollTop}`);

const btnBox = await page.evaluate(() => {
  const b = document.querySelector('[data-testid="scroll-to-bottom-button"]');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, visible: r.width > 0 && r.height > 0 };
});
assert.ok(btnBox?.visible, "scroll-to-bottom button must be visible after scrolling up");
await page.mouse.click(btnBox.x, btnBox.y);
await page.waitForTimeout(1800);
const scrolledDown = await findTranscript();
console.log(`real scroll-button click: ${scrolledUp.scrollTop} -> ${scrolledDown?.scrollTop} (max ${scrolledDown ? scrolledDown.scrollHeight - scrolledDown.clientHeight : "?"})`);
assert.ok(
  scrolledDown && scrolledDown.scrollTop > scrolledDown.scrollHeight - scrolledDown.clientHeight - 40,
  `REGRESSION: real click on scroll-to-bottom did not reach the bottom (scrollTop=${scrolledDown?.scrollTop})`,
);

// 6. Jump widget: present, visible, docked to the input block (composer
//    card + pill shelf) and — the actual guarantee — rock-steady while the
//    transcript scrolls. An earlier content-aware placement walked the pad
//    upward past clickable rows and made it teleport on every scroll.
const jumpProbe = () =>
  page.evaluate(() => {
    const info = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) };
    };
    const w = document.getElementById("cogmind-jump-widget");
    const card = document.querySelector('[data-testid="message-input-root"]');
    const pill = document.querySelector('[data-testid="composer-diff-stat-pill"], [data-testid="composer-track-scroll"]');
    const pr = pill?.getBoundingClientRect();
    const cr = card?.getBoundingClientRect();
    const blockTop = Math.min(cr?.y ?? Infinity, pr && pr.width > 0 ? pr.y : Infinity);
    const wr = w?.getBoundingClientRect();
    return {
      present: !!w,
      display: w ? getComputedStyle(w).display : null,
      pad: info(w),
      card: info(card),
      blockTop: Math.round(blockTop),
      // Docked = flush with the block's left edge, sitting just above it,
      // or centred in a wide left gutter (same y-centre as the block).
      flushLeft: !!wr && !!cr ? Math.abs(wr.x - cr.x) <= 1 : false,
      gapAbove: wr ? Math.round(blockTop - wr.bottom) : null,
    };
  });
const jumpProbe0 = await jumpProbe();
console.log("jump widget:", JSON.stringify(jumpProbe0));
assert.ok(jumpProbe0.present, "jump widget must exist in the DOM");
assert.notEqual(jumpProbe0.display, "none", "jump widget must be visible when a transcript exists");
assert.ok(jumpProbe0.flushLeft, "REGRESSION: jump widget must line up with the input window's left edge");
assert.ok(
  jumpProbe0.gapAbove !== null && jumpProbe0.gapAbove >= 8,
  `REGRESSION: jump widget must keep a gap above the input block (got ${jumpProbe0.gapAbove})`,
);
{
  const before = await findTranscript();
  const y0 = jumpProbe0.pad?.y;
  await page.evaluate((top) => {
    for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
      const cs = getComputedStyle(el);
      if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && el.clientHeight > 300 && el.querySelector('[data-testid="user-message"]')) {
        el.scrollTop = Math.max(0, top - 220);
        return;
      }
    }
  }, before?.scrollTop ?? 0);
  await page.waitForTimeout(1500);
  const jumpProbe1 = await jumpProbe();
  console.log(`jump widget after scroll: y ${y0} -> ${jumpProbe1.pad?.y}`);
  assert.equal(jumpProbe1.pad?.y, y0, "REGRESSION: jump widget must not move while the transcript scrolls");
}

const userOffsets = () =>
  page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
      const cs = getComputedStyle(el);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
        el.clientHeight > 300 &&
        el.querySelector('[data-testid="user-message"]')
      ) {
        const r0 = el.getBoundingClientRect();
        if (r0.width <= 400) continue;
        const offs = [...el.querySelectorAll<HTMLElement>('[data-testid="user-message"]')].map((m) => {
          const r = m.getBoundingClientRect();
          return Math.round(r.top - r0.top + el.scrollTop);
        });
        return { top: Math.round(el.scrollTop), offs };
      }
    }
    return null;
  });

const jumpBox = await page.evaluate(() => {
  const btn = document.querySelector('#cogmind-jump-widget button[data-cogmind-jump="prev"]');
  const r = btn!.getBoundingClientRect();
  const d = document.querySelector('#cogmind-jump-widget button[data-cogmind-jump="next"]')!.getBoundingClientRect();
  return { prev: { x: r.x + r.width / 2, y: r.y + r.height / 2 }, next: { x: d.x + d.width / 2, y: d.y + d.height / 2 } };
});

await page.mouse.click(jumpBox.prev.x, jumpBox.prev.y);
await page.waitForTimeout(1200);
const atFirst = await userOffsets();
console.log(`jump PREV from bottom: ${JSON.stringify(atFirst)}`);
assert.ok(
  atFirst && Math.abs(atFirst.top - (atFirst.offs[atFirst.offs.length - 1] - 12)) <= 24,
  "jump PREV must land on the last user message",
);

// NEXT from the last message is a boundary: it must stay there (clamped),
// and scrolling to top + NEXT must land exactly on the first message.
await page.mouse.click(jumpBox.next.x, jumpBox.next.y);
await page.waitForTimeout(1200);
const afterNext = await userOffsets();
assert.ok(
  afterNext && Math.abs(afterNext.top - atFirst.top) <= 24,
  "jump NEXT on the last message must stay clamped in place",
);

const backToTop = await findTranscript();
assert.ok(backToTop, "transcript must still be found");
await page.mouse.move(backToTop.cx, backToTop.cy);
for (let i = 0; i < 25; i++) {
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(30);
}
await page.waitForTimeout(800);
await page.mouse.click(jumpBox.next.x, jumpBox.next.y);
await page.waitForTimeout(1200);
const atSecond = await userOffsets();
console.log(`jump NEXT from top: ${JSON.stringify(atSecond)}`);
assert.ok(
  atSecond && Math.abs(atSecond.top - (atSecond.offs[0] - 12)) <= 24,
  "jump NEXT from the top must land on the first user message",
);

// 7. Band visibility: pixel-diff the transcript region with the band shown
//    vs hidden. The band paints over transparent areas at ~2-3.5% alpha.
const region = await page.evaluate(() => {
  for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
    const cs = getComputedStyle(el);
    if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && el.clientHeight > 300) {
      const r = el.getBoundingClientRect();
      if (r.width > 400) {
        return { x: Math.round(r.x) + 200, y: Math.round(r.y) + 50, width: 300, height: 200 };
      }
    }
  }
  return null;
});
await page.screenshot({ path: "test/artifacts/band-on.png", clip: region });
await page.evaluate(() => {
  for (const b of document.querySelectorAll("[data-cogmind-crt-band]") as NodeListOf<HTMLElement>) {
    b.style.visibility = "hidden";
  }
});
await page.waitForTimeout(100);
await page.screenshot({ path: "test/artifacts/band-off.png", clip: region });
await page.evaluate(() => {
  for (const b of document.querySelectorAll("[data-cogmind-crt-band]") as NodeListOf<HTMLElement>) {
    b.style.visibility = "visible";
  }
});
const bandDiff = await page.evaluate(async ([on, off]) => {
  const load = (d: string) =>
    new Promise<HTMLImageElement>((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.src = `data:image/png;base64,${d}`;
    });
  const [iOn, iOff] = await Promise.all([load(on), load(off)]);
  const c = document.createElement("canvas");
  c.width = iOn.width;
  c.height = iOn.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(iOn, 0, 0);
  const a = ctx.getImageData(0, 0, c.width, c.height).data;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(iOff, 0, 0);
  const b2 = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b2[i]) + Math.abs(a[i + 1] - b2[i + 1]) + Math.abs(a[i + 2] - b2[i + 2]) > 0) n++;
  }
  return n;
}, [
  fs.readFileSync("test/artifacts/band-on.png").toString("base64"),
  fs.readFileSync("test/artifacts/band-off.png").toString("base64"),
]);
console.log("band pixel diff (changed px):", bandDiff);
assert.ok(bandDiff > 0, "roll band must be visible in the transcript region");

// Screenshots for human review.
await page.screenshot({ path: "test/artifacts/with-theme.png" });
console.log("VISUAL HARNESS: all assertions passed");
await browser.close();

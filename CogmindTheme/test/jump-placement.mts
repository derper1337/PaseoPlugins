// Placement / stability probe: loads the real Paseo web app (plugins run
// from the server, which serves this directory), opens a session with user
// messages, then measures the jump pad and the scroll-to-bottom button
// against the input block at several scroll positions. Run:
//   LD_LIBRARY_PATH=/tmp/pwlibs/ext/usr/lib/x86_64-linux-gnu \
//     node --experimental-strip-types --no-warnings test/jump-placement.mts
// Env: W/H viewport (default 940x760), LABEL substring of a session title
// (e.g. LABEL="стрелочек" — a session whose workspace shows the diff-stat pill).
import { chromium } from "playwright-core";

const width = Number(process.env.W ?? 940);
const height = Number(process.env.H ?? 760);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width, height } });
await page.goto("http://127.0.0.1:6767/", { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(5000);
for (let i = 0; i < 4; i++) {
  const allow = await page.$('[data-testid="plugin-execution-approval-allow"]');
  if (!allow) break;
  await allow.click();
  // Approval reloads the client; wait for the sidebar to come back.
  await page.waitForTimeout(6000);
}

// Open some session, then walk the sidebar rows until one has user messages.
// Rows are buttons whose aria-label is the session title prefixed with "Open ".
let foundAny = false;
const tryRows = async (): Promise<boolean> => {
  for (let i = 0; i < 30; i++) {
    const rows = page.getByRole("button", {
      name: process.env.LABEL ? new RegExp(`^open .*${process.env.LABEL}`, "i") : /^open .+/i,
    });
    const count = await rows.count();
    if (i >= count) break;
    const label = (await rows.nth(i).getAttribute("aria-label")) ?? "";
    await rows.nth(i).click({ force: true, timeout: 5000 });
    await page.waitForTimeout(process.env.LABEL ? 7000 : 2500);
    const n = await page.evaluate(() => document.querySelectorAll('[data-testid="user-message"]').length);
    if (n < 1) continue;
    foundAny = true;
    const pill = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="composer-diff-stat-pill"]');
      return el ? el.getBoundingClientRect().width > 0 : false;
    });
    if (pill || !process.env.PILL) {
      console.log(`  opened "${label.slice(0, 40)}": user messages=${n} pill=${pill}`);
      return true;
    }
  }
  return foundAny;
};
if (!(await tryRows())) {
  console.log("no session with user messages found");
  await browser.close();
  process.exit(2);
}
await page.waitForTimeout(1500);

const scrollTo = async (delta: number) => {
  await page.evaluate((d) => {
    const sc = document.querySelector('[data-testid="agent-chat-scroll"]');
    if (sc) sc.scrollTop = Math.max(0, (d < 0 ? sc.scrollHeight : 0) + d);
  }, delta);
  await page.waitForTimeout(1800);
};

const probe = () =>
  page.evaluate(() => {
    const info = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
    };
    const w = document.getElementById("cogmind-jump-widget");
    const composer = document.querySelector('[data-testid="message-input-root"]');
    const pill = document.querySelector('[data-testid="composer-diff-stat-pill"], [data-testid="composer-track-scroll"]');
    const sb = document.querySelector("[data-cogmind-crt-scrollbtn]");
    const wr = w?.getBoundingClientRect();
    const sr = sb?.getBoundingClientRect();
    const cr = composer?.getBoundingClientRect();
    const pr = pill?.getBoundingClientRect();
    const blockTop = Math.min(cr?.y ?? Infinity, pr && pr.width > 0 ? pr.y : Infinity);
    return {
      pad: info(w),
      pill: info(pill),
      composer: info(composer),
      scrollBtn: info(sb),
      vars: {
        top: getComputedStyle(document.documentElement).getPropertyValue("--cogmind-sb-top"),
        right: getComputedStyle(document.documentElement).getPropertyValue("--cogmind-sb-right"),
        bottom: getComputedStyle(document.documentElement).getPropertyValue("--cogmind-sb-bottom"),
      },
      // Expectations: pad flush with the block's left edge and >= 8px above it;
      // scroll button flush with the card's right edge and >= 8px above the card
      // (or in a wide right gutter, centred on the block).
      padDxLeft: wr && cr ? +(wr.x - cr.x).toFixed(1) : null,
      padGapAboveBlock: wr ? +(blockTop - wr.bottom).toFixed(1) : null,
      sbDxRight: sr && cr ? +(cr.right - sr.right).toFixed(1) : null,
      sbGapAboveCard: sr && cr ? +(cr.y - sr.bottom).toFixed(1) : null,
      block: { top: blockTop, h: cr ? +(cr.bottom - blockTop).toFixed(1) : null },
    };
  });

const results: unknown[] = [];
for (const delta of [0, -400, -1200, 0]) {
  await scrollTo(delta);
  const r = await probe();
  results.push({
    scrollTop: await page.evaluate(() => document.querySelector('[data-testid="agent-chat-scroll"]')?.scrollTop),
    pad: r.pad && [r.pad.x, r.pad.y],
    sb: r.scrollBtn && [r.scrollBtn.x, r.scrollBtn.y],
    pill: !!r.pill && r.pill.w > 0,
    gapPad: r.padGapAboveBlock,
    gapSb: r.sbGapAboveCard,
    dx: [r.padDxLeft, r.sbDxRight],
  });
}
console.log(`${width}x${height}:`);
for (const r of results) console.log("  ", JSON.stringify(r));
console.log("  detail:", JSON.stringify(await probe()));
await page.screenshot({
  path: "test/artifacts/jump-placement.png",
  clip: { x: 0, y: Math.max(0, height - 300), width, height: Math.min(300, height) },
});
await browser.close();

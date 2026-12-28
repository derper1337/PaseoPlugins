// Unit tests for the pure CSS builder. Run: npm test
// (node --experimental-strip-types --test)
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCogmindCss, COGMIND_DEFAULTS, COGMIND_IDS } from "../shared/cogmind-css.ts";

const css = (overrides: Partial<typeof COGMIND_DEFAULTS> = {}) =>
  buildCogmindCss({ ...COGMIND_DEFAULTS, ...overrides });

test("always ships the font-face and icon angularization", () => {
  const c = css({ crt: false, font: false, squareCorners: false });
  assert.match(c, /font-family: "Cogmind Mono"/);
  assert.match(c, /stroke-linecap: square !important/);
  assert.match(c, /::selection/);
  assert.match(c, /scrollbar-thumb/);
  assert.match(c, /caret-color/);
});

test("icon angularization is pure styling: no hiding, no replacing", () => {
  const c = css();
  assert.doesNotMatch(c, /display:\s*none/);
  assert.doesNotMatch(c, /visibility:\s*hidden/);
  // square caps + miter joins, never transforms
  assert.match(c, /svg, svg \* \{ stroke-linecap: square/);
});

test("font override only when enabled", () => {
  const rule = /body, body \* \{ font-family: "Cogmind Mono"[^}]*!important/;
  assert.match(css(), rule);
  assert.doesNotMatch(css({ font: false }), rule);
});

test("square corners only when enabled", () => {
  assert.match(css(), /border-radius: 0 !important/);
  assert.doesNotMatch(css({ squareCorners: false }), /border-radius: 0 !important/);
});

test("crt overlay + band only when crt is on", () => {
  const on = css();
  assert.match(on, new RegExp(COGMIND_IDS.overlay));
  assert.match(on, new RegExp(COGMIND_IDS.band));
  assert.match(on, /repeating-linear-gradient/);

  const off = css({ crt: false });
  assert.doesNotMatch(off, new RegExp(COGMIND_IDS.overlay));
  assert.doesNotMatch(off, new RegExp(COGMIND_IDS.band));
});

test("shimmer is opt-in and gentle when enabled", () => {
  assert.equal(COGMIND_DEFAULTS.flicker, false, "flicker must default off");
  assert.doesNotMatch(css(), /cogmind-flicker/);
  const on = css({ flicker: true });
  assert.match(on, /cogmind-flicker/);
  assert.match(on, /ease-in-out/); // smooth breathing, no steps()
  assert.doesNotMatch(on, /steps\(/);
});

test("band is fixed and out of flow: it can never affect layout", () => {
  const c = css();
  assert.match(c, new RegExp(`\\[data-${COGMIND_IDS.band}\\]`));
  assert.match(c, /position: fixed;/);
  assert.match(c, /pointer-events: none;/);
  // regression guard: the sticky/flow variant once covered the whole screen
  assert.doesNotMatch(c, /position: sticky/);
  assert.ok(!/rgba\(180, 255, 210, 0\.[4-9]\)/.test(c), "band must stay dim");
});

test("REGRESSION: band host stacking is never raised", () => {
  // Raising the transcript host to z-index 1 stacked the chat content above
  // the app's own scroll-to-bottom button, so real mouse clicks landed on
  // the content instead of the button. The band must not touch host styles.
  const c = css();
  assert.doesNotMatch(c, new RegExp(`\\[data-${COGMIND_IDS.bandHost}\\]`));
  assert.doesNotMatch(c, /z-index: 1 !important/);
});

test("jump widget css ships only when enabled", () => {
  assert.equal(COGMIND_DEFAULTS.jumpWidget, true, "jump widget must default on");
  const on = css();
  assert.match(on, new RegExp(`#${COGMIND_IDS.jumpWidget}`));
  assert.match(on, /position: fixed/);
  const off = css({ jumpWidget: false });
  assert.doesNotMatch(off, new RegExp(`#${COGMIND_IDS.jumpWidget}`));
});

test("scroll-to-bottom button: fixed, anchored to the composer via custom properties with fixed fallbacks", () => {
  const c = css();
  assert.match(c, /position: fixed !important/);
  assert.match(c, /left: auto !important/);
  // JS (placeScrollButton) sets the three properties; the fallbacks are the
  // legacy fixed spot so the button is never unpositioned before the first scan.
  assert.match(c, /top: var\(--cogmind-sb-top, auto\) !important/);
  assert.match(c, /right: var\(--cogmind-sb-right, 18px\) !important/);
  assert.match(c, /bottom: var\(--cogmind-sb-bottom, 120px\) !important/);
  assert.match(c, /transform: none !important/);
  assert.match(c, /background: #0f7a3d !important/);
  assert.match(c, /z-index: 40 !important/);
});

test("timeline labels render as uppercase telemetry", () => {
  const c = css();
  assert.match(c, /text-transform: uppercase !important/);
  assert.match(c, /letter-spacing: 0\.14em/);
});

test("glow follows both crt and glow toggles", () => {
  assert.match(css(), /text-shadow: 0 0 2px/);
  assert.doesNotMatch(css({ glow: false }), /text-shadow: 0 0 2px/);
  assert.doesNotMatch(css({ crt: false }), /text-shadow: 0 0 2px/);
});

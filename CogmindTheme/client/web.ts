import { Platform } from "react-native";
import {
  buildCogmindCss,
  COGMIND_DEFAULTS,
  COGMIND_IDS,
  type CogmindSettings,
} from "../shared/cogmind-css";

// Sanctioned web-only module: the only place in the plugin that touches
// browser APIs. Every export is a no-op on iOS and Android, where Paseo
// renders through native views instead of the DOM.

interface CogmindEl {
  id: string;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
  appendChild<T>(node: T): T;
  insertBefore<T>(node: T, before: unknown): T;
  remove(): void;
  style: Record<string, string>;
  children: ArrayLike<CogmindEl>;
  firstChild: CogmindEl | null;
  firstElementChild: CogmindEl | null;
  parentElement: CogmindEl | null;
  closest(selector: string): CogmindEl | null;
  querySelector(selector: string): CogmindEl | null;
  querySelectorAll(selector: string): ArrayLike<CogmindEl>;
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
  scrollTo(options: { top: number }): void;
  addEventListener(type: string, listener: (ev?: unknown) => void): void;
}

interface Computed {
  backgroundColor: string;
  position: string;
  overflowY: string;
}

declare const document: {
  head: { appendChild<T>(node: T): T };
  // The overlay must live in the body: nothing inside <head> is ever rendered.
  body: { appendChild<T>(node: T): T } | null;
  createElement(tagName: string): CogmindEl & { innerHTML: string };
  createTextNode(text: string): unknown;
  getElementById(id: string): CogmindEl | null;
  querySelectorAll(selector: string): ArrayLike<CogmindEl>;
  elementsFromPoint(x: number, y: number): ArrayLike<CogmindEl>;
};
declare const localStorage: {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

// v2: flicker now defaults to off; bumping the key resets saved settings once.
export type { CogmindSettings } from "../shared/cogmind-css";
export { COGMIND_DEFAULTS } from "../shared/cogmind-css";

const LS_KEY = "cogmind-theme.settings.v2";

export function isCogmindWeb(): boolean {
  return Platform.OS === "web";
}

export function loadCogmindSettings(): CogmindSettings {
  if (Platform.OS !== "web") return { ...COGMIND_DEFAULTS };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { ...COGMIND_DEFAULTS };
    return { ...COGMIND_DEFAULTS, ...(JSON.parse(raw) as Partial<CogmindSettings>) };
  } catch {
    return { ...COGMIND_DEFAULTS };
  }
}

export function saveCogmindSettings(settings: CogmindSettings): void {
  if (Platform.OS !== "web") return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(settings));
  } catch {
    // Storage may be unavailable (private mode); styling still applies live.
  }
}

/** Module-level current settings so actions/toggles work outside React. */
let current: CogmindSettings | null = null;
let observer: { observe(target: unknown, options: unknown): void; disconnect(): void } | null = null;
let scanTimer: ReturnType<typeof setTimeout> | null = null;
let resizeHooked = false;

function settings(): CogmindSettings {
  if (!current) current = loadCogmindSettings();
  return current;
}

export function applyCogmindStyles(next?: CogmindSettings): void {
  if (Platform.OS !== "web") return;
  current = next ?? loadCogmindSettings();
  removeCogmindStyles();

  const style = document.createElement("style");
  style.id = COGMIND_IDS.style;
  style.setAttribute("data-cogmind", "true");
  style.appendChild(document.createTextNode(buildCogmindCss(current)));
  document.head.appendChild(style);

  if (current.crt) {
    const overlay = document.createElement("div");
    overlay.id = COGMIND_IDS.overlay;
    overlay.setAttribute("aria-hidden", "true");
    document.body?.appendChild(overlay);
    if (current.rollBand) insertBands();
  }

  // The mutation scan and resize hook run even with CRT off: they keep the
  // scroll-button marker and the jump widget in sync with the live DOM.
  startObserver();
  hookResize();
  updateJumpWidget();
}

function hookResize(): void {
  if (resizeHooked) return;
  const g = globalThis as {
    addEventListener?: (type: string, listener: () => void) => void;
  };
  if (!g.addEventListener) return;
  resizeHooked = true;
  g.addEventListener("resize", scheduleDecorate);
}

function unhookResize(): void {
  if (!resizeHooked) return;
  const g = globalThis as {
    removeEventListener?: (type: string, listener: () => void) => void;
  };
  g.removeEventListener?.("resize", scheduleDecorate);
  resizeHooked = false;
}

/** Re-measure live bands against their hosts and drop orphans whose host
 * left the DOM (React re-rendered the container). */
function refreshBands(): void {
  const alive = new Set<string>();
  for (const host of Array.from(document.querySelectorAll(`[data-${COGMIND_IDS.bandHost}]`))) {
    const id = host.getAttribute(`data-${COGMIND_IDS.bandHost}`) || "";
    alive.add(id);
    const r = rect(host);
    for (const band of Array.from(document.querySelectorAll(`[${COGMIND_IDS.bandFor}="${id}"]`))) {
      band.style.top = `${Math.round(r.y)}px`;
      band.style.left = `${Math.round(r.x)}px`;
      band.style.width = `${Math.round(r.width)}px`;
      band.style.height = `${Math.round(r.height)}px`;
    }
  }
  for (const band of Array.from(document.querySelectorAll(`[data-${COGMIND_IDS.band}]`))) {
    const id = band.getAttribute(COGMIND_IDS.bandFor) || "";
    if (!alive.has(id)) band.remove();
  }
}

export function removeCogmindStyles(): void {
  if (Platform.OS !== "web") return;
  observer?.disconnect();
  observer = null;
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = null;
  unhookResize();
  jumpToken++;
  document.getElementById(COGMIND_IDS.style)?.remove();
  document.getElementById(COGMIND_IDS.overlay)?.remove();
  document.getElementById(COGMIND_IDS.jumpWidget)?.remove();
  for (const el of Array.from(document.querySelectorAll(`[data-${COGMIND_IDS.band}]`))) {
    el.remove();
  }
  for (const el of Array.from(document.querySelectorAll(`[data-${COGMIND_IDS.bandHost}]`))) {
    el.removeAttribute(`data-${COGMIND_IDS.bandHost}`);
  }
}

export function toggleCogmindEffect(key: keyof CogmindSettings): void {
  const next = { ...settings(), [key]: !settings()[key] };
  saveCogmindSettings(next);
  applyCogmindStyles(next);
}

function computedStyle(el: CogmindEl): Computed {
  try {
    const gcs = (globalThis as unknown as { getComputedStyle?: (el: unknown) => Computed }).getComputedStyle;
    return gcs ? gcs(el) : { backgroundColor: "", position: "", overflowY: "" };
  } catch {
    return { backgroundColor: "", position: "", overflowY: "" };
  }
}

function rect(el: CogmindEl): { x: number; y: number; width: number; height: number } {
  try {
    const r = (el as unknown as { getBoundingClientRect?: () => { x: number; y: number; width: number; height: number } }).getBoundingClientRect?.();
    if (r) return r;
  } catch {
    // ignore
  }
  return { x: 0, y: 0, width: 0, height: 0 };
}

function viewportH(): number {
  try {
    return (globalThis as { innerHeight?: number }).innerHeight ?? 900;
  } catch {
    return 900;
  }
}

let bandSeq = 0;

/** The band is a body-level FIXED element sized to its target container;
 * the container itself is raised above it. Fixed = out of flow: the band can
 * never stretch, push or reposition real content. */
function attachBand(host: CogmindEl): void {
  if (host.getAttribute(`data-${COGMIND_IDS.bandHost}`)) return;
  const r = rect(host);
  if (r.width < 120 || r.height < 80) return;
  // Skip opaque containers: the band would be invisible behind them anyway.
  const bg = computedStyle(host).backgroundColor;
  if (/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(bg) && !/rgba\(/.test(bg)) return;

  const id = String(++bandSeq);
  host.setAttribute(`data-${COGMIND_IDS.bandHost}`, id);

  const band = document.createElement("div");
  band.setAttribute(`data-${COGMIND_IDS.band}`, "");
  band.setAttribute(COGMIND_IDS.bandFor, id);
  band.setAttribute("aria-hidden", "true");
  band.style.top = `${Math.round(r.y)}px`;
  band.style.left = `${Math.round(r.x)}px`;
  band.style.width = `${Math.round(r.width)}px`;
  band.style.height = `${Math.round(r.height)}px`;
  const strip = document.createElement("div");
  strip.setAttribute("data-cogmind-crt-bandstrip", "");
  band.appendChild(strip);
  document.body?.appendChild(band);
}

/** The band sweeps under the chat transcript, the composer and the sessions
 * list — behind their content, never touching layout. */
function insertBands(): void {
  // 1. Chat transcript (and any other tall scroller).
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    const cs = computedStyle(el);
    const r = rect(el);
    if (
      (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 40 &&
      el.clientHeight > 200 &&
      r.width > 200
    ) {
      attachBand(el);
    }
  }

  // 2. Composer: the container around the prompt textarea.
  for (const el of Array.from(document.querySelectorAll("textarea"))) {
    let host: CogmindEl | null = el.parentElement;
    let guard = 0;
    while (host && guard++ < 4) {
      const r = rect(host);
      if (r.width >= 260 && r.y > viewportH() * 0.55) {
        attachBand(host);
        break;
      }
      host = host.parentElement;
    }
  }

  // 3. Sessions list: the tall column on the left with several rows.
  let best: CogmindEl | null = null;
  let bestChildren = 0;
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    const r = rect(el);
    if (r.x <= 40 && r.height > 300 && el.children.length > bestChildren) {
      bestChildren = el.children.length;
      best = el;
    }
  }
  if (best) attachBand(best);
}

const LABEL_RE = /^(thinking|думает|думание|выполнение команды|running command|command \()/i;
const SCROLL_LABEL_RE =
  /^(scroll to bottom|scroll to latest|промотать вниз|прокрутить вниз|к последнему сообщению|в (самый )?низ|в конец чата)/i;
const USER_MESSAGE_SELECTOR = '[data-testid="user-message"]';

// --- Message jump widget -------------------------------------------------
// A compact ▲▼ pad in the bottom-left corner of the chat transcript pane.
// It complements the app's own outline rail (chat-outline-tick-*) with
// sequential jumps across the user's own messages.

let jumpToken = 0;

/** The tall transcript scroller that actually contains user messages. */
function findTranscript(): CogmindEl | null {
  let best: CogmindEl | null = null;
  let bestHeight = 0;
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    const cs = computedStyle(el);
    if (cs.overflowY !== "auto" && cs.overflowY !== "scroll") continue;
    if (el.clientHeight < 200) continue;
    const r = rect(el);
    if (r.width < 400) continue;
    if (!el.querySelector(USER_MESSAGE_SELECTOR)) continue;
    if (el.clientHeight > bestHeight) {
      best = el;
      bestHeight = el.clientHeight;
    }
  }
  return best;
}

/** Offsets (scroller-relative top coordinates) of the user's messages. */
function userMessageOffsets(scroller: CogmindEl): number[] {
  const s = rect(scroller);
  const out: number[] = [];
  for (const el of Array.from(scroller.querySelectorAll(USER_MESSAGE_SELECTOR))) {
    const r = rect(el);
    if (r.height <= 0) continue;
    out.push(Math.round(r.y - s.y + scroller.scrollTop));
  }
  return out.sort((a, b) => a - b);
}

export function removeJumpWidget(): void {
  jumpToken++;
  document.getElementById(COGMIND_IDS.jumpWidget)?.remove();
}

function ensureJumpWidget(): CogmindEl | null {
  const existing = document.getElementById(COGMIND_IDS.jumpWidget);
  if (existing) return existing;
  if (!document.body) return null;
  const w = document.createElement("div");
  w.id = COGMIND_IDS.jumpWidget;
  w.setAttribute("aria-label", "Cogmind: jump between your messages / переход по вашим сообщениям");
  const up = document.createElement("button");
  up.setAttribute("type", "button");
  up.setAttribute("data-cogmind-jump", "prev");
  up.setAttribute("aria-label", "Cogmind: previous user message / предыдущее ваше сообщение");
  up.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
  up.addEventListener("click", () => {
    jumpToUserMessage(-1);
  });
  const down = document.createElement("button");
  down.setAttribute("type", "button");
  down.setAttribute("data-cogmind-jump", "next");
  down.setAttribute("aria-label", "Cogmind: next user message / следующее ваше сообщение");
  down.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
  down.addEventListener("click", () => {
    jumpToUserMessage(1);
  });
  w.appendChild(up);
  w.appendChild(down);
  w.style.display = "none";
  document.body.appendChild(w);
  return w;
}

/** Position / show / hide the widget against the live transcript rect.
 * Runs on every debounced DOM scan, so pane resizes and sidebar toggles
 * keep the pad in a free spot near the chat's bottom-left. */
function updateJumpWidget(): void {
  if (!settings().jumpWidget) {
    removeJumpWidget();
    return;
  }
  const w = ensureJumpWidget();
  if (!w) return;
  const scroller = findTranscript();
  if (!scroller || userMessageOffsets(scroller).length === 0) {
    w.style.display = "none";
    return;
  }
  const tr = rect(scroller);
  const spot = findJumpSpot(tr, w);
  w.style.display = "flex";
  w.style.left = `${Math.round(spot.x)}px`;
  w.style.top = `${Math.round(spot.y)}px`;
}

const JUMP_W = 56;
const JUMP_H = 30;
const INTERACTIVE_SEL =
  'button, a, input, textarea, select, [role="button"], [role="tab"], [role="menuitem"], [role="option"]';

/** True when any interactive app element sits under the widget rect: our
 * pad must never steal clicks from the turn footer, subagent chips,
 * composer controls or the outline rail. pointer-events:none decorations
 * (CRT overlay, bands) are skipped by hit testing automatically. */
function coversInteractive(x: number, y: number, widget: CogmindEl): boolean {
  const points: Array<[number, number]> = [
    [x + 4, y + JUMP_H / 2],
    [x + JUMP_W - 4, y + JUMP_H / 2],
    [x + JUMP_W / 2, y + 4],
    [x + JUMP_W / 2, y + JUMP_H - 4],
  ];
  for (const [px, py] of points) {
    let stack: ArrayLike<CogmindEl>;
    try {
      stack = document.elementsFromPoint(px, py);
    } catch {
      return true;
    }
    for (const el of Array.from(stack)) {
      // Anything belonging to the widget itself (buttons, svg, paths) is safe.
      if (el === widget || el.closest(`#${COGMIND_IDS.jumpWidget}`)) continue;
      if (el.closest(INTERACTIVE_SEL)) return true;
      // Non-interactive paint above is fine (e.g. the CRT overlay is
      // pointer-events:none and never shows up here); keep scanning down
      // the stack for an interactive element.
    }
  }
  return false;
}

/** Free-spot search, best candidate first:
 * 1. the composer's left gutter (dead space on wide layouts),
 * 2. the strip between the composer and the window bottom,
 * 3. the transcript's bottom-left corner, nudged upward past anything
 *    interactive (turn footers, subagent chips, the outline rail). */
function findJumpSpot(tr: { x: number; y: number; width: number; height: number }, widget: CogmindEl): { x: number; y: number } {
  let composer: { x: number; y: number; width: number; height: number } | null = null;
  for (const el of Array.from(document.querySelectorAll('[data-testid="message-input-root"]'))) {
    const r = rect(el);
    if (r.width > 120 && r.height > 40) {
      composer = r;
      break;
    }
  }

  // 1. Left of the composer card.
  if (composer && composer.x - tr.x >= JUMP_W + 20) {
    const x = composer.x - JUMP_W - 8;
    const y = composer.y + Math.max(0, (composer.height - JUMP_H) / 2);
    return { x, y: Math.min(Math.max(y, composer.y - 2), composer.y + composer.height - JUMP_H) };
  }

  // 2. Under the composer, above the window edge.
  const vh = viewportH();
  if (composer && vh - (composer.y + composer.height) >= JUMP_H + 10) {
    return { x: tr.x + 10, y: composer.y + composer.height + 6 };
  }

  // 3. Bottom-left of the transcript, walking up over interactive rows.
  let x = tr.x + 10;
  let y = tr.y + tr.height - JUMP_H - 8;
  for (let i = 0; i < 12 && y > tr.y + 8; i++) {
    if (!coversInteractive(x, y, widget)) break;
    y -= 36;
  }
  return { x, y };
}

/** Jump to the previous (-1) or next (+1) user message relative to the
 * current scroll position. Re-aligns for a few frames afterwards: the app
 * reflows the transcript during streaming and can shift offsets under us.
 * Returns false when there is no transcript to jump in. */
export function jumpToUserMessage(dir: -1 | 1): boolean {
  if (Platform.OS !== "web") return false;
  const scroller = findTranscript();
  if (!scroller) return false;
  const offsets = userMessageOffsets(scroller);
  if (offsets.length === 0) return false;
  const cur = scroller.scrollTop;
  const above = offsets.filter((o) => o < cur - 4);
  const below = offsets.filter((o) => o > cur + 4);
  const raw =
    dir < 0
      ? above.length
        ? above[above.length - 1]
        : offsets[0]
      : below.length
        ? below[0]
        : offsets[offsets.length - 1];
  const index = offsets.indexOf(raw);
  const token = ++jumpToken;
  const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
  const align = (): boolean => {
    const fresh = userMessageOffsets(scroller);
    if (index >= fresh.length) return true;
    const want = Math.max(0, fresh[index] - 12);
    if (Math.abs(scroller.scrollTop - want) > 2) scroller.scrollTo({ top: want });
    return false;
  };
  if (align() || !raf) return true;
  let frames = 0;
  const step = (): void => {
    if (token !== jumpToken) return;
    if (align() || ++frames > 40) return;
    raf(step);
  };
  raf(step);
  return true;
}

/** One decorative sweep over the live DOM: marks spinners, timeline labels
 * and the scroll button. Marker attributes only — nothing is hidden,
 * replaced or moved by JS (the jump widget is an additive element of our
 * own, not a modification of the app's DOM). Debounced. */
function decorate(): void {
  // Scroll-to-bottom: ONLY a <button> whose own aria-label says so. Glyph
  // matching is forbidden here: the same chevron-down path is used by the
  // attachment, model and thinking pickers, and fixing those tears the
  // composer apart.
  for (const el of Array.from(document.querySelectorAll("button[aria-label]"))) {
    if (el.getAttribute(`data-${COGMIND_IDS.scrollBtn}`)) continue;
    const label = el.getAttribute("aria-label") || "";
    if (!SCROLL_LABEL_RE.test(label.trim())) continue;
    const r = rect(el);
    if (r.width < 20 || r.width > 64 || r.height < 20 || r.height > 64) continue;
    el.setAttribute(`data-${COGMIND_IDS.scrollBtn}`, "");
  }

  // Timeline status labels become telemetry readouts.
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    if (el.children.length !== 0 || el.getAttribute(`data-${COGMIND_IDS.label}`)) continue;
    const text = (el as unknown as { textContent?: string }).textContent?.trim() ?? "";
    if (text.length > 0 && text.length <= 48 && LABEL_RE.test(text)) {
      el.setAttribute(`data-${COGMIND_IDS.label}`, "");
    }
  }

  // Spinners: small JS-driven rotating elements.
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    const st = el.getAttribute("style");
    if (!st || !st.includes("rotate")) continue;
    const r = rect(el);
    if (r.width === 0 || r.width > 32) continue;
    el.setAttribute(`data-${COGMIND_IDS.spinner}`, "");
  }
}

function scheduleDecorate(): void {
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(() => {
    scanTimer = null;
    try {
      decorate();
      updateJumpWidget();
      if (settings().crt && settings().rollBand) {
        insertBands();
        refreshBands();
      }
    } catch {
      // Decorations are cosmetic; never let a scan error propagate.
    }
  }, 150);
}

function startObserver(): void {
  if (observer) return;
  const ctor = (globalThis as { MutationObserver?: new (cb: () => void) => { observe(target: unknown, options: unknown): void; disconnect(): void } })
    .MutationObserver;
  if (!ctor) return;
  observer = new ctor(scheduleDecorate);
  observer.observe(document.body ?? document, { childList: true, subtree: true });
  scheduleDecorate();
}

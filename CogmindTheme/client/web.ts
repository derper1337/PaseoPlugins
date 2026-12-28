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
  documentElement: { style: { setProperty(name: string, value: string): void; removeProperty(name: string): void } } | null;
  createElement(tagName: string): CogmindEl & { innerHTML: string };
  createTextNode(text: string): unknown;
  getElementById(id: string): CogmindEl | null;
  querySelector(selector: string): CogmindEl | null;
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
  // Drop the scroll-button anchor so the app's own placement returns.
  document.documentElement?.style.removeProperty("--cogmind-sb-top");
  document.documentElement?.style.removeProperty("--cogmind-sb-right");
  document.documentElement?.style.removeProperty("--cogmind-sb-bottom");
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

function viewportW(): number {
  try {
    return (globalThis as { innerWidth?: number }).innerWidth ?? 1440;
  } catch {
    return 1440;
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

/** Position / show / hide the pad and anchor the scroll button against the
 * live transcript + composer rects. Runs on every debounced DOM scan, so
 * pane resizes, sidebar toggles and composer growth keep both controls
 * docked to the input window. Positions derive from layout rects only —
 * never from transcript content — so scrolling never makes them jump. */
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
  const card = findComposer();
  const block = card ? composerBlock(card) : null;
  placeScrollButton(block, card);
  const spot = findJumpSpot(tr, block);
  w.style.display = "flex";
  w.style.left = `${Math.round(spot.x)}px`;
  w.style.top = `${Math.round(spot.y)}px`;
}

// Must mirror the CSS in buildCogmindCss: two 30px buttons with a 4px gap.
// (An earlier 56 here under-counted the pad, so the gutter test never let it
// dock beside the composer and it drifted up over the transcript instead.)
const JUMP_BTN = 30;
const JUMP_GAP = 4;
const JUMP_W = JUMP_BTN * 2 + JUMP_GAP;
const JUMP_H = JUMP_BTN;
/** Breathing room between a control and the input block / window edges. */
const JUMP_MARGIN = 8;
/** Assumed scroll-to-bottom size until the real button is on screen. */
const SCROLL_BTN_FALLBACK = 48;

type Box = { x: number; y: number; width: number; height: number };

/** Last measured size of the app's scroll-to-bottom button (it is only
 * mounted while the transcript is detached from the bottom). */
let scrollBtnSize: { w: number; h: number } | null = null;

/** Rects of the chat outline rail — the only interactive thing that may live
 * in the transcript's side gutters. Read geometrically, never by hit-testing
 * transcript content: hit-testing made the controls jump while scrolling. */
function outlineRailRects(): Box[] {
  const out: Box[] = [];
  for (const el of Array.from(document.querySelectorAll('[data-testid="chat-outline-rail"]'))) {
    const r = rect(el);
    if (r.width > 0 && r.height > 0) out.push(r);
  }
  return out;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** The composer card: the bordered input box the user types into. Primary
 * hook is the app's own test id; the fallback walks up from a visible
 * textarea in the lower half of the window to its first bordered ancestor,
 * so the pad keeps docking even if the test id is renamed. */
function findComposer(): Box | null {
  for (const el of Array.from(document.querySelectorAll('[data-testid="message-input-root"]'))) {
    const r = rect(el);
    if (r.width > 120 && r.height > 40) return r;
  }
  const vh = viewportH();
  for (const el of Array.from(document.querySelectorAll("textarea"))) {
    const tr = rect(el);
    if (tr.width < 120 || tr.height < 16 || tr.y < vh * 0.5) continue;
    let host = el.parentElement;
    for (let guard = 0; host && guard < 6; guard++, host = host.parentElement) {
      const r = rect(host);
      if (r.width > 120 && r.height >= 40 && r.height < vh * 0.8 && r.y + r.height > vh * 0.5) return r;
    }
  }
  return null;
}

/** The input block as the user sees it: the composer card plus the pill
 * shelf the app pins right above it in the same column (diff stat, plugin
 * pills, subagent chips). The shelf is absolutely positioned in the stream
 * container, not inside the card, so the card alone would make the pad sit
 * glued to the "+n -m" chip. Returns the union; the card alone when the
 * shelf is hidden (e.g. while a draft is being typed). */
function composerBlock(card: Box): Box {
  let top = card.y;
  for (const el of Array.from(
    document.querySelectorAll('[data-testid="composer-track-scroll"], [data-testid="composer-diff-stat-pill"]'),
  )) {
    const r = rect(el);
    if (r.width <= 0 || r.height <= 0) continue;
    // Must share the card's column and sit directly above it.
    if (r.x + r.width < card.x - 1 || r.x > card.x + card.width + 1) continue;
    if (r.y + r.height > card.y + 1 || r.y + r.height < card.y - 160) continue;
    top = Math.min(top, r.y);
  }
  return { x: card.x, y: top, width: card.width, height: card.y + card.height - top };
}

/** Anchor the app's own scroll-to-bottom button to the composer through
 * custom properties consumed by the stylesheet. Content-independent by
 * design — it never depends on what the transcript shows under it, so it
 * cannot jump while scrolling:
 * 1. in the right gutter, vertically centred on the input block, when the
 *    gutter fits the button with margins;
 * 2. otherwise directly above the composer card, flush with its right edge,
 *    8px above it (the shelf's pills are left-aligned, so that corner is
 *    the quietest spot next to the input window).
 * Without a composer the stylesheet's fixed fallback applies. */
function placeScrollButton(block: Box | null, card: Box | null): void {
  const root = document.documentElement;
  if (!root) return;
  if (!block || !card) {
    root.style.removeProperty("--cogmind-sb-top");
    root.style.removeProperty("--cogmind-sb-right");
    root.style.removeProperty("--cogmind-sb-bottom");
    return;
  }
  const btn = document.querySelector(`[data-${COGMIND_IDS.scrollBtn}]`);
  const br = btn ? rect(btn) : null;
  if (br && br.width > 0 && br.height > 0) scrollBtnSize = { w: br.width, h: br.height };
  const bw = scrollBtnSize?.w ?? SCROLL_BTN_FALLBACK;
  const bh = scrollBtnSize?.h ?? SCROLL_BTN_FALLBACK;
  const vw = viewportW();
  const gutter = vw - (card.x + card.width);
  let top: number;
  let right: number;
  if (gutter >= bw + JUMP_MARGIN * 2) {
    right = gutter - bw - JUMP_MARGIN;
    top = block.y + Math.max(0, (block.height - bh) / 2);
  } else {
    right = Math.max(JUMP_MARGIN, gutter);
    top = card.y - bh - JUMP_MARGIN;
  }
  root.style.setProperty("--cogmind-sb-top", `${Math.round(top)}px`);
  root.style.setProperty("--cogmind-sb-right", `${Math.round(right)}px`);
  root.style.setProperty("--cogmind-sb-bottom", "auto");
}

/** Where the pad goes. Content-independent by design (see placeScrollButton):
 * 1. the input block's left gutter, vertically centred on it, when the
 *    gutter is wide enough for the pad with margins and the chat outline
 *    rail does not live there (wide layouts);
 * 2. otherwise directly above the block, left edge flush with it, 8px above
 *    it — the default spot; clamped to the transcript horizontally;
 * 3. without a composer: the transcript's bottom-left corner.
 * The pad may float over plain text or a turn footer; it never moves on
 * its own while the transcript scrolls. */
function findJumpSpot(tr: Box, block: Box | null): { x: number; y: number } {
  if (block) {
    const gx = block.x - JUMP_W - JUMP_MARGIN;
    const gy = block.y + Math.max(0, (block.height - JUMP_H) / 2);
    const inGutter: Box = { x: gx, y: gy, width: JUMP_W, height: JUMP_H };
    if (block.x - tr.x >= JUMP_W + JUMP_MARGIN * 2 && !outlineRailRects().some((rail) => overlaps(inGutter, rail))) {
      return { x: gx, y: gy };
    }
    const x = Math.min(Math.max(block.x, tr.x + JUMP_MARGIN), tr.x + tr.width - JUMP_W - JUMP_MARGIN);
    return { x, y: block.y - JUMP_H - JUMP_MARGIN };
  }
  return { x: tr.x + JUMP_MARGIN + 4, y: tr.y + tr.height - JUMP_H - 8 };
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

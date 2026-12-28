import { FONT_FACE_CSS } from "./font-data.ts";

export interface CogmindSettings {
  /** Master CRT switch: scanlines, aperture grille, vignette, shimmer. */
  crt: boolean;
  /** Subtle phosphor shimmer on the overlay. Off by default: many eyes read it as flicker. */
  flicker: boolean;
  /** Slow rolling scan band under chat / composer content. */
  rollBand: boolean;
  /** Phosphor bloom: a faint glow around text. */
  glow: boolean;
  /** Angular crisp monospace type (JetBrains Mono) across the app. */
  font: boolean;
  /** Kill every rounded corner. */
  squareCorners: boolean;
  /** Bottom-left ▲▼ widget that jumps between the user's own messages. */
  jumpWidget: boolean;
}

export const COGMIND_DEFAULTS: CogmindSettings = {
  crt: true,
  flicker: false,
  rollBand: true,
  glow: true,
  font: true,
  squareCorners: true,
  jumpWidget: true,
};

export const COGMIND_IDS = {
  style: "cogmind-theme-styles",
  overlay: "cogmind-crt-overlay",
  band: "cogmind-crt-band",
  bandFor: "data-cogmind-crt-bandfor",
  bandHost: "cogmind-crt-bandhost",
  scrollBtn: "cogmind-crt-scrollbtn",
  spinner: "cogmind-crt-spinner",
  label: "cogmind-crt-label",
  jumpWidget: "cogmind-jump-widget",
} as const;

/** Colors shared between the theme palette and generated CSS. */
export const COGMIND_COLORS = {
  accent: "#54ff78",
  bg: "#000000",
  border: "#45b271",
  scrollBtnBg: "#0f7a3d",
  scrollBtnText: "#ffffff",
  bandRgba: "180, 255, 210",
} as const;

/**
 * Pure CSS builder: no DOM, no React Native. Runs identically in the plugin's
 * web entry and in node tests, so tests assert on exactly what ships.
 */
export function buildCogmindCss(settings: CogmindSettings): string {
  const parts: string[] = [
    ":root { color-scheme: dark; }",
    FONT_FACE_CSS,
    // Crisp square selection with phosphor green.
    "::selection { background: #0f7a3d; color: #ffffff; }",
    // Green caret in text inputs, like a terminal cursor.
    "input, textarea { caret-color: #54ff78; }",
    // Hard-edged scrollbars: no pill shapes, thin green thumb on black.
    "::-webkit-scrollbar { width: 10px; height: 10px; background: #000000; }",
    "::-webkit-scrollbar-thumb { background: #2f9e58; border: 1px solid #45b271; }",
    "::-webkit-scrollbar-thumb:hover { background: #3ec272; }",
    "::-webkit-scrollbar-corner { background: #000000; }",
    // Angular iconography: square caps and miter joins beat the rounded
    // presentation attributes lucide ships on every host icon. Pure styling:
    // nothing is hidden, moved or replaced.
    "svg, svg * { stroke-linecap: square !important; stroke-linejoin: miter !important; }",
  ];

  if (settings.font) {
    parts.push(
      'body, body * { font-family: "Cogmind Mono", ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace !important; }',
    );
  }

  if (settings.squareCorners) {
    parts.push("*, *::before, *::after { border-radius: 0 !important; }");
  }

  // Sidebar session status indicators: the 6px status dots and the 14px
  // running ring are tiny against the phosphor palette. The row container is
  // a fixed icon box with center alignment, so growing the glyph inside it
  // never pushes the title text or the timestamp aside. Scoped to the exact
  // test IDs from the app source (sidebar-workspace-row-content.tsx): the
  // static dots (done/attention) grow 6 -> 9px; running and waiting rings
  // scale as a whole via transform (out of layout flow) so their internal
  // arcs keep their proportions. Icon-carrying buckets (needs_input, folder
  // kinds) keep their SVG glyphs untouched.
  parts.push(`
[data-testid="workspace-status-indicator-done"] > div,
[data-testid="workspace-status-indicator-attention"] > div {
  width: 9px !important;
  height: 9px !important;
}
[data-testid="workspace-status-indicator-running"] [data-testid="status-ring"],
[data-testid="workspace-status-indicator-waiting"] [data-testid="status-waiting-ring"] {
  transform: scale(1.18) !important;
}`);

  // Spinners: crisp pixel edges and segmented strokes, the tactical look.
  parts.push(`
#${COGMIND_IDS.spinner} svg { shape-rendering: crispEdges; }
#${COGMIND_IDS.spinner} svg * { stroke-dasharray: 4 2.5 !important; stroke-linecap: square !important; }
[style*="rotate"] svg { shape-rendering: crispEdges; }`);

  // The scroll-to-bottom affordance, anchored by JS to the input block
  // (composer card + pill shelf) through custom properties — see
  // placeScrollButton in client/web.ts. The fallbacks keep the old fixed
  // spot until the first measurement. Terminal green, clearly separated
  // from body text.
  parts.push(`
[data-${COGMIND_IDS.scrollBtn}] {
  position: fixed !important;
  left: auto !important;
  top: var(--cogmind-sb-top, auto) !important;
  right: var(--cogmind-sb-right, 18px) !important;
  bottom: var(--cogmind-sb-bottom, 120px) !important;
  transform: none !important;
  margin: 0 !important;
  z-index: 40 !important;
  background: ${COGMIND_COLORS.scrollBtnBg} !important;
  border: 1px solid ${COGMIND_COLORS.accent} !important;
  box-shadow: 0 0 10px rgba(84, 255, 120, 0.65) !important;
  color: ${COGMIND_COLORS.scrollBtnText} !important;
}
[data-${COGMIND_IDS.scrollBtn}] * {
  color: ${COGMIND_COLORS.scrollBtnText} !important;
  stroke: ${COGMIND_COLORS.scrollBtnText};
}`);

  // Timeline status labels ("Thinking...", "Running command (n)"):
  // uppercase telemetry-style readouts in phosphor green.
  parts.push(`
[data-${COGMIND_IDS.label}] {
  color: ${COGMIND_COLORS.accent} !important;
  text-transform: uppercase !important;
  letter-spacing: 0.14em !important;
  text-shadow: 0 0 6px rgba(84, 255, 120, 0.65);
}`);

  if (settings.crt) {
    // The rolling band is a body-level FIXED element sized to its target
    // container. It carries pointer-events: none and deliberately does NOT
    // touch the stacking of its host: an earlier revision raised hosts to
    // z-index 1, which stacked the chat transcript above the app's own
    // scroll-to-bottom button and made it unclickable. The band now simply
    // paints over transparent areas at ~2-3.5% alpha; explicit z-index
    // contexts (modals, menus) still paint above it.
    parts.push(`
[data-${COGMIND_IDS.band}] {
  position: fixed;
  display: block;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}
[data-${COGMIND_IDS.band}] > * {
  position: absolute;
  left: 0;
  right: 0;
  top: -30%;
  height: 30%;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(${COGMIND_COLORS.bandRgba}, 0.02) 45%, rgba(${COGMIND_COLORS.bandRgba}, 0.035) 50%, rgba(${COGMIND_COLORS.bandRgba}, 0.02) 55%, rgba(0, 0, 0, 0) 100%);
  animation: cogmind-roll 7s linear infinite;
}
@keyframes cogmind-roll {
  from { transform: translateY(0); }
  to { transform: translateY(460%); }
}
#${COGMIND_IDS.overlay} {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483646;
  overflow: hidden;
}
#${COGMIND_IDS.overlay}::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 130% 100% at 50% 50%, rgba(0, 0, 0, 0) 60%, rgba(0, 0, 0, 0.38) 100%),
    repeating-linear-gradient(180deg, rgba(0, 0, 0, 0.22) 0px, rgba(0, 0, 0, 0.22) 1px, rgba(0, 0, 0, 0) 1px, rgba(0, 0, 0, 0) 3px),
    repeating-linear-gradient(90deg, rgba(120, 255, 160, 0.025) 0px, rgba(90, 255, 130, 0.018) 1px, rgba(90, 200, 130, 0.025) 2px, rgba(0, 0, 0, 0) 3px);
}`);

    if (settings.flicker) {
      // Smooth, slow and shallow: a breathing phosphor, not a strobe.
      parts.push(`
#${COGMIND_IDS.overlay}::after {
  content: "";
  position: absolute;
  inset: 0;
  background: rgba(0, 255, 130, 0.015);
  mix-blend-mode: screen;
  animation: cogmind-flicker 6s ease-in-out infinite;
}
@keyframes cogmind-flicker {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}`);
    }
  }

  // Message jump widget: a compact ▲▼ pad pinned to the bottom-left corner
  // of the chat transcript pane. Geometry (left/top) is applied by JS from
  // the live transcript rect; the CSS here only defines the look.
  if (settings.jumpWidget) {
    parts.push(`
#${COGMIND_IDS.jumpWidget} {
  position: fixed;
  display: flex;
  flex-direction: row;
  gap: 4px;
  z-index: 2147483640;
}
#${COGMIND_IDS.jumpWidget} button {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  margin: 0;
  background: rgba(0, 0, 0, 0.85);
  border: 1px solid ${COGMIND_COLORS.border};
  color: ${COGMIND_COLORS.accent};
  cursor: pointer;
  box-shadow: 0 0 6px rgba(84, 255, 120, 0.25);
}
#${COGMIND_IDS.jumpWidget} button:hover {
  background: ${COGMIND_COLORS.scrollBtnBg};
  color: ${COGMIND_COLORS.scrollBtnText};
}
#${COGMIND_IDS.jumpWidget} button:active {
  background: ${COGMIND_COLORS.accent};
  color: #000000;
}
#${COGMIND_IDS.jumpWidget} button svg {
  stroke: currentColor;
}`);
  }

  if (settings.crt && settings.glow) {
    parts.push(
      "body, body * { text-shadow: 0 0 2px rgba(60, 255, 115, 0.28), 0 0 7px rgba(0, 255, 130, 0.1); }",
    );
  }

  return parts.join("\n");
}

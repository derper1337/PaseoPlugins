import type { PluginThemeColors, PluginThemeContribution } from "@getpaseo/plugin";

/**
 * Cogmind-inspired palette (P1 phosphor green).
 *
 * Deep near-black green surfaces with brighter phosphor-green frames, bright
 * green monospace text and the signature vivid green accent — the classic
 * military CRT terminal look. Status colors (success/warning/danger) are
 * derived by the host from this palette, so alarms keep their amber/red
 * contrast against the green field.
 */
export const cogmindColors: PluginThemeColors = {
  background: "#000000",
  foreground: "#3dff60",
  raised: "#0b1d11",
  control: "#0e2817",
  border: "#45b271",
  accent: "#54ff78",
  mutedForeground: "#3fbf63",
  ring: "#66ff8c",
  sidebar: "#000000",
  sidebarHover: "#123a22",
  sidebarSelected: "#1f5b34",
  surface3: "#173625",
  surface4: "#257142",
  foregroundExtraMuted: "#2f9a52",
};

export const cogmindTheme: PluginThemeContribution = {
  id: "cogmind",
  name: "Cogmind Terminal",
  appearance: "dark",
  colors: cogmindColors,
};

# Cogmind Theme

A Paseo theme plugin that reshapes the interface into the military AI-terminal
aesthetic of Grid Sage Games' Cogmind: deep black-green surfaces, thin
phosphor-green frames, pale green monospace text and hard square edges, with
an optional CRT layer on top.

## What it does

- **Cogmind Terminal theme** (Settings → Appearance): a dark P1-phosphor
  palette built around near-black green backgrounds, green borders and a
  bright green accent. Paseo derives status, diff, syntax and terminal colors
  from it.
- **CRT overlay** (web/desktop): scanlines, a faint RGB aperture grille, a
  corner vignette, an optional phosphor shimmer and a slow rolling scan band.
- **Angular monospace type** (web/desktop): JetBrains Mono (variable weight),
  chosen for its sharp letterforms and full Cyrillic support. The font is
  inlined in the plugin, so nothing loads from the network.
- **Square corners** (web/desktop): every border radius is removed, matching
  Cogmind's hard-edged panels.
- **Message jump widget** (web/desktop): a compact ▲▼ pad that jumps to
  your previous / next message. Complements the built-in outline rail with
  sequential stepping. Both the pad and the app's own scroll-to-bottom
  button are anchored to the *input block* — the composer card together
  with the pill shelf (diff stat, plugin pills, subagent chips) the app
  pins right above it: in the block's side gutter, vertically centred, when
  the gutter is wide enough; otherwise directly above it with the pad flush
  left above the shelf and the scroll button flush right above the card,
  8px clear of both. Positions derive from layout rects only, never from
  transcript content, so scrolling never makes the controls jump; they may
  float over text or a turn footer. Toggles via Settings → Plugins →
  Cogmind Theme, Ctrl+K ("Cogmind: jump …") or Mod+Alt+ArrowUp /
  Mod+Alt+ArrowDown.

## How it works

The theme itself is pure data contributed through the plugin API. The CRT and
typography layer is a stylesheet plus a fixed, non-interactive overlay element
injected on web clients only; native mobile clients get the colors without the
CRT effects. Toggles live in Settings → Plugins → Cogmind Theme and are stored
per device, so the look is restored on every reload without opening settings.

## Setup

Enable plugins on the host, install the plugin, then pick **Cogmind Terminal**
under Settings → Appearance. No accounts or external tools are involved.

## Capabilities and limits

- The CRT overlay, font and corner styles apply to the app running in a
  browser or the desktop app; phones and tablets receive the color theme only.
- The jump widget and its hotkeys work on web/desktop. On very long sessions
  the transcript is virtualized by the app, so a single jump may land on the
  next already-mounted message; repeated presses walk through the rest.
- All processing is local. Nothing is sent anywhere.
- Settings persist per device in local storage. Resetting the settings or
  disabling the plugin returns the interface to the previous appearance.

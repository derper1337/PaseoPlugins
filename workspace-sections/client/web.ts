import { Platform } from "react-native";

/**
 * Web-only helpers. Paseo renders the desktop app with React Native Web, and the browser's own
 * context menu (Copy / Paste / Select All) opens on the DOM `contextmenu` event, which React
 * Native does not route through component props on every renderer. The plugin cancels that event
 * at the document level, but only for presses that land on plugin-owned rows: text inputs and the
 * rest of the app keep their native menu.
 */

type Listener = (event: { preventDefault(): void; target: unknown }) => void;

/** Minimal structural view of the DOM, so this file needs no `DOM` lib in tsconfig. */
interface DomNode {
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
}
function doc(): DomNode | null {
  if (Platform.OS !== "web") return null;
  // Accessed through globalThis: the plugin tsconfig ships without the DOM lib by design.
  const candidate = (globalThis as { document?: DomNode }).document;
  return candidate ?? null;
}

let installed: { remove(): void } | null = null;

function isInsideRow(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const node = target as { closest?: (selector: string) => { } | null };
  if (typeof node.closest !== "function") return false;
  // Rows carry data-testid="ws-…"; the plugin menu carries role="menuitem"/"menu".
  return !!node.closest('[data-testid^="ws-"], [role="menuitem"], [aria-label="Close menu"]');
}

function isEditable(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const node = target as { closest?: (selector: string) => {} | null; isContentEditable?: boolean };
  if (node.isContentEditable) return true;
  return typeof node.closest === "function" && !!node.closest("input, textarea");
}

/** Run `onEscape` when the Escape key is pressed. Returns a remover. */
export function onEscapeKey(onEscape: () => void): { remove(): void } {
  if (Platform.OS !== "web") return { remove() {} };
  const document = doc();
  if (!document) return { remove() {} };
  const listener: Listener = (event) => {
    const key = (event as { key?: string }).key;
    if (key === "Escape") onEscape();
  };
  document.addEventListener("keydown", listener);
  return { remove: () => document.removeEventListener("keydown", listener) };
}

/** Cancel the browser context menu for right-clicks on plugin rows. Returns a remover. */
export function suppressNativeContextMenuOnRows(): { remove(): void } {
  const document = doc();
  if (!document) return { remove() {} };
  if (installed) return installed;
  const listener: Listener = (event) => {
    if (isEditable(event.target)) return;
    if (isInsideRow(event.target)) event.preventDefault();
  };
  document.addEventListener("contextmenu", listener);
  installed = {
    remove() {
      document.removeEventListener("contextmenu", listener);
      installed = null;
    },
  };
  return installed;
}

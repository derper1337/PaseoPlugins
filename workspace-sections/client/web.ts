import { Platform } from "react-native";

/**
 * Web-only helpers. The desktop app runs on React Native Web inside Electron, and Electron
 * shows its own native context menu (Copy / Paste / Select All) for any `contextmenu` event that
 * reaches the app shell. React Native primitives carry no `onContextMenu`, and a listener on the
 * document is too late: the event has already bubbled. The working approach (the one the
 * fs-tree plugin uses in this same app) is a `contextmenu` listener on the row's own DOM node,
 * attached through a ref callback, which calls both preventDefault and stopPropagation.
 */

export interface ContextPosition {
  /** Window coordinates of the right-click. */
  x: number;
  y: number;
}

interface MinimalElement {
  addEventListener?: (type: string, listener: (event: MinimalEvent) => void) => void;
  removeEventListener?: (type: string, listener: (event: MinimalEvent) => void) => void;
}

interface MinimalEvent {
  preventDefault?: () => void;
  stopPropagation?: () => void;
  clientX?: number;
  clientY?: number;
  /** Mouse button: 2 for a right click; 0 for a touch or pen long press (and the keyboard Menu key). */
  button?: number;
}

/**
 * Ref callback: attaches a `contextmenu` listener to the rendered node. Returns a detach
 * function, or `null` off the web platform so callers can skip the ref entirely.
 */
export const attachContextMenu:
  | ((node: unknown, open: (position: ContextPosition, button: number | null) => void) => () => void)
  | null =
  Platform.OS === "web"
    ? (node, open) => {
        const el = node as MinimalElement | null;
        if (!el || typeof el.addEventListener !== "function") return () => {};
        const listener = (event: MinimalEvent) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          open({ x: event.clientX ?? 0, y: event.clientY ?? 0 }, typeof event.button === "number" ? event.button : null);
        };
        el.addEventListener("contextmenu", listener);
        return () => el.removeEventListener?.("contextmenu", listener);
      }
    : null;

/** Listen to `type` on a rendered node. Returns a remover, or a no-op off the web platform. */
export function listenOnNode(node: unknown, type: string, handler: () => void): { remove(): void } {
  const el = node as MinimalElement | null;
  if (Platform.OS !== "web" || !el || typeof el.addEventListener !== "function") return { remove() {} };
  const listener = () => handler();
  el.addEventListener(type, listener);
  return { remove: () => el.removeEventListener?.(type, listener) };
}

/** Run `onKey` for a keydown at the document level. Returns a remover. */
export function onDocumentKey(key: string, onKey: () => void): { remove(): void } {
  if (Platform.OS !== "web") return { remove() {} };
  const document = (globalThis as { document?: MinimalElement }).document;
  if (!document || typeof document.addEventListener !== "function") return { remove() {} };
  const listener = (event: MinimalEvent & { key?: string }) => {
    if (event.key === key) onKey();
  };
  document.addEventListener("keydown", listener as (event: MinimalEvent) => void);
  return { remove: () => document.removeEventListener?.("keydown", listener as (event: MinimalEvent) => void) };
}

import { Platform } from "react-native";

/**
 * Web-only helpers for the row context menu. RN primitives carry no `onContextMenu`, so the
 * listener is attached to the rendered DOM node behind the `Pressable` ref. Every export is
 * `null` on native clients (iOS/Android use long-press instead) and all DOM access stays here,
 * as the plugin platform rules require.
 */

export interface ContextPosition {
  /** Viewport coordinates of the right-click. */
  x: number;
  y: number;
}

export interface ContainerMetrics {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface MinimalElement {
  addEventListener?: (type: string, listener: (event: MinimalEvent) => void) => void;
  removeEventListener?: (type: string, listener: (event: MinimalEvent) => void) => void;
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
}

interface MinimalEvent {
  preventDefault?: () => void;
  stopPropagation?: () => void;
  clientX?: number;
  clientY?: number;
}

/**
 * Attaches a `contextmenu` listener to a rendered node. Returns a detach function, or `null`
 * when called on a native platform or before the node exists.
 */
export const attachContextMenu:
  | ((node: unknown, open: (position: ContextPosition) => void) => () => void)
  | null =
  Platform.OS === "web"
    ? (node, open) => {
        const el = node as MinimalElement | null;
        if (!el || typeof el.addEventListener !== "function") return () => {};
        const listener = (event: MinimalEvent) => {
          event.preventDefault?.();
          event.stopPropagation?.();
          open({ x: event.clientX ?? 0, y: event.clientY ?? 0 });
        };
        el.addEventListener("contextmenu", listener);
        return () => el.removeEventListener?.("contextmenu", listener);
      }
    : null;

/** Viewport metrics of a rendered node, or `null` off-web / before mount. */
export const measureContainer: ((node: unknown) => ContainerMetrics | null) | null =
  Platform.OS === "web"
    ? (node) => {
        const el = node as MinimalElement | null;
        const rect = el?.getBoundingClientRect?.();
        if (!rect) return null;
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      }
    : null;

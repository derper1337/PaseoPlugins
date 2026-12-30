import { Platform } from "react-native";

// The chosen root is a per-device UI preference, so it lives in localStorage on web clients only
// (the same approach the theme plugins take). Native clients start from the default root.
interface MinimalLocalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

declare const localStorage: MinimalLocalStorage | undefined;

const ROOT_KEY = "fs-tree.root.v1";
const HIDE_HIDDEN_KEY = "fs-tree.hideHidden.v1";

export function loadSavedRoot(): string | null {
  if (Platform.OS !== "web") return null;
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(ROOT_KEY);
    return typeof raw === "string" && raw.trim().length > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function saveRoot(root: string): void {
  if (Platform.OS !== "web") return;
  try {
    localStorage?.setItem(ROOT_KEY, root);
  } catch {
    // Private mode or quota errors: the choice just does not persist.
  }
}

/** `true`/`false` when the device has a saved choice, `null` when it does not. */
export function loadSavedHideHidden(): boolean | null {
  if (Platform.OS !== "web") return null;
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(HIDE_HIDDEN_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
    return null;
  } catch {
    return null;
  }
}

export function saveHideHidden(value: boolean): void {
  if (Platform.OS !== "web") return;
  try {
    localStorage?.setItem(HIDE_HIDDEN_KEY, value ? "1" : "0");
  } catch {
    // Private mode or quota errors: the choice just does not persist.
  }
}

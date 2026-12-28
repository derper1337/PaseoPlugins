import { Platform } from "react-native";

// The chosen root is a per-device UI preference, so it lives in localStorage on web clients only
// (the same approach the theme plugins take). Native clients start from the default root.
interface MinimalLocalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

declare const localStorage: MinimalLocalStorage | undefined;

const ROOT_KEY = "fs-tree.root.v1";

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

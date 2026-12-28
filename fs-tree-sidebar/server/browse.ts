import { readdir, stat } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import path from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import { fsRootsRpc, listDirRpc, type FsEntry } from "../shared/rpc";

/** Directories larger than this are cut off; the UI says so instead of pretending. */
const MAX_ENTRIES = 2000;

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/**
 * Expands a user-supplied path: `~` and `~/…` go against the host home directory, everything
 * else must be absolute. Returns a normalized absolute path or throws.
 */
export function resolveFsPath(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error("Empty path.");
  if (raw === "~") return homedir();
  if (raw.startsWith("~/")) {
    return path.resolve(homedir(), raw.slice(2));
  }
  if (/^~[^/\\]/.test(raw)) {
    throw new Error("Only `~` and `~/…` home paths are supported.");
  }
  if (!path.isAbsolute(raw)) {
    throw new Error(`Not an absolute path: ${raw}`);
  }
  return path.resolve(raw);
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

/**
 * Lists one directory. Read-only: `readdir` plus `stat` for symlinks only, so huge folders stay
 * fast. Entries are directories-first, then files, each alphabetical; past `MAX_ENTRIES` the rest
 * is dropped and `truncated` is set. Read failures come back as `error` instead of an exception.
 */
export async function listDir(input: RpcInput<typeof listDirRpc>) {
  let resolved: string;
  try {
    resolved = resolveFsPath(input.path);
  } catch (error) {
    return { path: input.path, entries: [], truncated: false, error: toErrorMessage(error) };
  }

  try {
    const dirents = await readdir(resolved, { withFileTypes: true });
    const entries: FsEntry[] = [];
    let truncated = false;
    for (const dirent of dirents) {
      if (entries.length >= MAX_ENTRIES) {
        truncated = true;
        break;
      }
      let kind: FsEntry["kind"] = dirent.isDirectory() ? "directory" : "file";
      if (dirent.isSymbolicLink()) {
        // Follow symlinks so links to directories expand like directories; dangling ones stay files.
        try {
          const target = await stat(path.join(resolved, dirent.name));
          kind = target.isDirectory() ? "directory" : "file";
        } catch {
          kind = "file";
        }
      }
      entries.push({ name: dirent.name, path: path.join(resolved, dirent.name), kind });
    }
    entries.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
      return collator.compare(a.name, b.name);
    });
    return { path: resolved, entries, truncated, error: null };
  } catch (error) {
    return { path: resolved, entries: [], truncated: false, error: toErrorMessage(error) };
  }
}

export async function fsRoots() {
  const home = homedir();
  const projectsDir = path.join(home, "projects");
  let projects: string | null = null;
  try {
    if ((await stat(projectsDir)).isDirectory()) projects = projectsDir;
  } catch {
    projects = null;
  }
  return { home, projects, hostname: hostname() };
}

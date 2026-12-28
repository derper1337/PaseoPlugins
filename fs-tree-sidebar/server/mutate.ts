import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import { createEntryRpc, deleteEntryRpc, renameEntryRpc } from "../shared/rpc";
import { resolveFsPath } from "./browse";

/**
 * Mutating file operations behind the tree's context menu. Every path goes through
 * `resolveFsPath` (`~` expansion, `.`/`..` resolution); names are bare entry names validated by
 * the RPC's Zod schema, so `..`-style escapes through the name are impossible.
 */

/** Creates an empty file (never overwrites) or a directory (fails when it exists). */
export async function createEntry({ parent, name, kind }: RpcInput<typeof createEntryRpc>) {
  const dir = resolveFsPath(parent);
  const target = path.join(dir, name);
  if (kind === "directory") {
    await mkdir(target);
  } else {
    await writeFile(target, "", { flag: "wx" });
  }
  return { path: target };
}

/** Deletes a file or a directory tree. */
export async function deleteEntry({ path: target }: RpcInput<typeof deleteEntryRpc>) {
  await rm(resolveFsPath(target), { recursive: true });
  return { deleted: true as const };
}

/** Renames (or moves within the same directory) an entry. */
export async function renameEntry({ path: target, name }: RpcInput<typeof renameEntryRpc>) {
  const from = resolveFsPath(target);
  const to = path.join(path.dirname(from), name);
  await rename(from, to);
  return { path: to };
}

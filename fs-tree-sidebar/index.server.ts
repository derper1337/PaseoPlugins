import type { PluginServerContext } from "@getpaseo/plugin/server";
import { fsRoots, listDir } from "./server/browse";
import { createEntry, deleteEntry, renameEntry } from "./server/mutate";
import {
  createEntryRpc,
  deleteEntryRpc,
  fsRootsRpc,
  listDirRpc,
  renameEntryRpc,
} from "./shared/rpc";

export default function contribute(server: PluginServerContext) {
  server.handle(listDirRpc, listDir);
  server.handle(fsRootsRpc, fsRoots);
  server.handle(createEntryRpc, createEntry);
  server.handle(deleteEntryRpc, deleteEntry);
  server.handle(renameEntryRpc, renameEntry);
  return () => {};
}

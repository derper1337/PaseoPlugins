import type { PluginServerContext } from "@getpaseo/plugin/server";
import { fsRoots, listDir } from "./server/browse";
import { fsRootsRpc, listDirRpc } from "./shared/rpc";

export default function contribute(server: PluginServerContext) {
  server.handle(listDirRpc, listDir);
  server.handle(fsRootsRpc, fsRoots);
  return () => {};
}

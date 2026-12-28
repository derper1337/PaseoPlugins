import type { PluginClientContext } from "@getpaseo/plugin/client";
import { ZaiConnectionSettings } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "connection",
    title: "Z.AI connection",
    icon: "Gauge",
    Component: ZaiConnectionSettings,
  });
  return () => {};
}

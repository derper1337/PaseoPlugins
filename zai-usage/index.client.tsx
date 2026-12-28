import type { PluginClientContext } from "@getpaseo/plugin/client";
import { ZAI_GAUGE_SVG } from "./shared/icon";
import { ZaiConnectionSettings } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "connection",
    title: "Z.AI connection",
    icon: { svg: ZAI_GAUGE_SVG },
    Component: ZaiConnectionSettings,
  });
  return () => {};
}

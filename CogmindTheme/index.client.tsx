import { Platform } from "react-native";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { CogmindSettingsScreen } from "./client/settings-screen";
import { cogmindTheme } from "./client/theme";
import {
  applyCogmindStyles,
  isCogmindWeb,
  loadCogmindSettings,
  removeCogmindStyles,
  toggleCogmindEffect,
} from "./client/web";

export default function contribute(client: PluginClientContext) {
  // Official color theme: Settings -> Appearance -> Cogmind Terminal.
  client.addTheme(cogmindTheme);

  // Tunables: Settings -> Plugins -> Cogmind Theme (cog).
  client.addSettingsScreen({
    id: "settings",
    title: "Cogmind CRT",
    icon: "Monitor",
    Component: CogmindSettingsScreen,
  });

  // Quick toggles from the Command Center (Ctrl+K) and hotkeys.
  client.addAction({
    id: "toggle.crt",
    title: "Cogmind: toggle CRT overlay",
    icon: "Monitor",
    context: "global",
    run: () => {
      toggleCogmindEffect("crt");
    },
  });
  client.addAction({
    id: "toggle.band",
    title: "Cogmind: toggle roll band",
    icon: "Waves",
    context: "global",
    run: () => {
      toggleCogmindEffect("rollBand");
    },
  });
  client.addAction({
    id: "toggle.glow",
    title: "Cogmind: toggle phosphor glow",
    icon: "Sparkles",
    context: "global",
    run: () => {
      toggleCogmindEffect("glow");
    },
  });
  client.addAction({
    id: "toggle.all",
    title: "Cogmind: toggle all CRT effects",
    icon: "Power",
    context: "global",
    run: () => {
      toggleCogmindEffect("crt");
    },
  });
  client.addKeybinding({ action: "toggle.crt", combo: "Mod+Alt+C" });
  client.addKeybinding({ action: "toggle.band", combo: "Mod+Alt+B" });
  client.addCommandCenterItem({ id: "cc-crt", action: "toggle.crt", keywords: ["crt", "scanlines", "theme", "когмайнд"] });
  client.addCommandCenterItem({ id: "cc-band", action: "toggle.band", keywords: ["band", "roll", "полоса", "theme"] });
  client.addCommandCenterItem({ id: "cc-glow", action: "toggle.glow", keywords: ["glow", "bloom", "свечение", "theme"] });
  client.addCommandCenterItem({ id: "cc-all", action: "toggle.all", keywords: ["effects", "crt", "все эффекты", "theme"] });

  // Apply the CRT / font / corner treatment immediately on load so the look
  // survives app restarts without opening the settings screen.
  if (isCogmindWeb()) {
    applyCogmindStyles(loadCogmindSettings());
  }

  return () => {
    if (Platform.OS === "web") {
      removeCogmindStyles();
    }
  };
}

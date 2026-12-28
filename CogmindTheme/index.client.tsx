import { Platform } from "react-native";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { CogmindSettingsScreen } from "./client/settings-screen";
import { cogmindTheme } from "./client/theme";
import {
  applyCogmindStyles,
  isCogmindWeb,
  jumpToUserMessage,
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
  client.addAction({
    id: "toggle.jump",
    title: "Cogmind: toggle message jump widget",
    icon: "ChevronsUpDown",
    context: "global",
    run: () => {
      toggleCogmindEffect("jumpWidget");
    },
  });
  client.addAction({
    id: "jump.prev",
    title: "Cogmind: jump to previous user message",
    icon: "ChevronUp",
    context: "global",
    run: () => {
      jumpToUserMessage(-1);
    },
  });
  client.addAction({
    id: "jump.next",
    title: "Cogmind: jump to next user message",
    icon: "ChevronDown",
    context: "global",
    run: () => {
      jumpToUserMessage(1);
    },
  });
  client.addKeybinding({ action: "toggle.crt", combo: "Mod+Alt+C" });
  client.addKeybinding({ action: "toggle.band", combo: "Mod+Alt+B" });
  client.addKeybinding({ action: "jump.prev", combo: "Mod+Alt+ArrowUp" });
  client.addKeybinding({ action: "jump.next", combo: "Mod+Alt+ArrowDown" });
  client.addCommandCenterItem({ id: "cc-crt", action: "toggle.crt", keywords: ["crt", "scanlines", "theme", "когмайнд"] });
  client.addCommandCenterItem({ id: "cc-band", action: "toggle.band", keywords: ["band", "roll", "полоса", "theme"] });
  client.addCommandCenterItem({ id: "cc-glow", action: "toggle.glow", keywords: ["glow", "bloom", "свечение", "theme"] });
  client.addCommandCenterItem({ id: "cc-all", action: "toggle.all", keywords: ["effects", "crt", "все эффекты", "theme"] });
  client.addCommandCenterItem({ id: "cc-jump", action: "toggle.jump", keywords: ["jump", "widget", "переход", "виджет", "theme"] });
  client.addCommandCenterItem({ id: "cc-jump-prev", action: "jump.prev", keywords: ["jump", "previous", "назад", "сообщение"] });
  client.addCommandCenterItem({ id: "cc-jump-next", action: "jump.next", keywords: ["jump", "next", "вперед", "сообщение"] });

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

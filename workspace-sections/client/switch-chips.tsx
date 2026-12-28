import { useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginSidebarViewController } from "@getpaseo/plugin/client";

/**
 * The two sidebar chips: `Workspaces | Sections`. Rendered from a sidebar header item, so they sit
 * in the sidebar's nav area and stay visible on every view — the stock workspaces list included.
 * `Workspaces` returns to the stock view, `Sections` selects this plugin's view.
 */
export function createViewSwitchChips(sidebarView: PluginSidebarViewController) {
  const subscribe = (listener: () => void) => sidebarView.subscribe(listener);
  const getSnapshot = () => sidebarView.isActive("sections");

  return function ViewSwitchChips({ theme }: { theme: PluginTheme }) {
    const sectionsActive = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const colors = theme.colors;
    const fontSmall = theme.fontSize?.sm ?? 11;

    const chip = (label: string, active: boolean, onPress: undefined | (() => void)) => (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={({ pressed }) => ({
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: 6,
          backgroundColor: active ? colors.surface2 : pressed ? colors.surface1 : "transparent",
        })}
      >
        <Text
          style={{
            color: active ? colors.foreground : colors.foregroundMuted,
            fontSize: fontSmall,
            fontWeight: active ? "600" : "400",
          }}
        >
          {label}
        </Text>
      </Pressable>
    );

    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, paddingBottom: 2 }}>
        {chip(
          "Workspaces",
          !sectionsActive,
          sectionsActive ? () => void sidebarView.selectDefault() : undefined,
        )}
        {chip("Sections", sectionsActive, sectionsActive ? undefined : () => void sidebarView.select("sections"))}
      </View>
    );
  };
}

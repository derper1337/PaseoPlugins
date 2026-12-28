import { useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginSidebarViewController } from "@getpaseo/plugin/client";

/**
 * The two sidebar chips: `Workspaces | Files`. Rendered from a sidebar header item, so they sit
 * in the sidebar's nav area and stay visible on every view — the stock workspaces list included.
 * `Workspaces` returns to the stock view, `Files` selects this plugin's tree.
 */
export function createViewSwitchChips(sidebarView: PluginSidebarViewController) {
  const subscribe = (listener: () => void) => sidebarView.subscribe(listener);
  const getSnapshot = () => sidebarView.isActive("files");

  return function ViewSwitchChips({ theme, insetTop }: { theme: PluginTheme; insetTop?: number }) {
    const filesActive = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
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
          backgroundColor: active
            ? colors.surface2
            : pressed
              ? colors.surface1
              : "transparent",
        })}
      >
        <Text
          style={{
            color: active ? colors.accent ?? colors.foreground : colors.foregroundMuted,
            fontSize: fontSmall,
            fontWeight: active ? "600" : "400",
          }}
        >
          {label}
        </Text>
      </Pressable>
    );

    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 4,
          paddingTop: insetTop ?? 0,
          paddingBottom: 2,
        }}
      >
        {chip("Workspaces", !filesActive, filesActive ? () => void sidebarView.selectDefault() : undefined)}
        {chip("Files", filesActive, filesActive ? undefined : () => void sidebarView.select("files"))}
      </View>
    );
  };
}

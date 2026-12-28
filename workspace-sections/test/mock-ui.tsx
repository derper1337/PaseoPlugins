// Mock of "@getpaseo/plugin/client/ui" for the browser harness.
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

export function Icon({ name, size = 14, color = "#888" }: any) {
  const glyph: Record<string, string> = {
    ChevronRight: "▸",
    ChevronDown: "▾",
    GripVertical: "⠿",
    TriangleAlert: "⚠",
  };
  return (
    <Text style={{ fontSize: size ?? 12, color, width: size + 2, textAlign: "center" }}>
      {glyph[name] ?? "◇"}
    </Text>
  );
}

export function ProjectIcon({ project, displayName }: any) {
  const letter = (displayName ?? project?.id ?? "?").slice(0, 1).toUpperCase();
  const [hue] = useState(
    Array.from(String(project?.id ?? "x")).reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 360,
  );
  return (
    <View
      style={{
        width: 13,
        height: 13,
        borderRadius: 3,
        backgroundColor: `hsl(${hue} 30% 45%)`,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 2,
      }}
    >
      <Text style={{ fontSize: 9, color: "#fff" }}>{letter}</Text>
    </View>
  );
}

export const ScrollView = (props: any) => {
  const { style, contentContainerStyle, ...rest } = props;
  return (
    <View style={[style, { overflow: "auto" as const, flex: 1 }]} {...rest}>
      <View style={contentContainerStyle}>{props.children}</View>
    </View>
  );
};

export function SidebarRow(_props: any) {
  return null;
}

export const SettingsSection = ({ title, children }: any) => (
  <View style={{ padding: 12 }}>
    <Text style={{ color: "#fff", fontWeight: "700" }}>{title}</Text>
    {children}
  </View>
);
export const SettingsCard = ({ children }: any) => <View>{children}</View>;
export const SettingsRow = ({ label, children }: any) => (
  <View style={{ flexDirection: "row", gap: 8, padding: 6 }}>
    <Text style={{ color: "#ccc" }}>{label}</Text>
    {children}
  </View>
);
export function SettingsInput(_props: any) {
  return null;
}
export function SettingsSelect(_props: any) {
  return null;
}
export function SettingsAction(_props: any) {
  return null;
}
export function ProviderIcon(_props: any) {
  return null;
}
export function Modal(_props: any) {
  return null;
}
export function useToast() {
  return { show: () => {}, toast: () => {} };
}
export function StreamedText(_props: any) {
  return null;
}
export function Shortcut(_props: any) {
  return null;
}

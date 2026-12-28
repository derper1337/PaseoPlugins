import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";

export interface MenuEntry {
  id: string;
  label: string;
  /** Renders in the danger colour; use for destructive actions. */
  danger?: boolean;
  /** Show instead of `label` when set, in the muted colour, and ignore the press. */
  disabled?: boolean;
  onSelect(): void;
}

/**
 * A small custom context menu. Paseo does not expose its native sidebar menu to plugins, so this
 * is a plugin-owned menu anchored under the row that opened it. Dismisses on outside press or
 * on an explicit close. The anchor is given in window coordinates.
 */
export function ContextMenu({
  x,
  y,
  viewportWidth,
  viewportHeight,
  entries,
  onClose,
  theme,
}: {
  x: number;
  y: number;
  /** Viewport size in window coordinates, used to keep the menu on screen. */
  viewportWidth: number;
  viewportHeight: number;
  entries: MenuEntry[];
  onClose(): void;
  theme: PluginSidebarViewProps["theme"];
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const left = Math.max(6, Math.min(x, viewportWidth - (size?.w ?? 160) - 6));
  const top = size && y + size.h > viewportHeight ? Math.max(6, y - size.h) : y;
  return (
    // Backdrop: a plain press target. It must not claim the responder, otherwise the sidebar
    // cannot be scrolled (or interacted with) while the menu is open.
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close menu"
      onPress={onClose}
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 50 }}
    >
      <View
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setSize({ w: width, h: height });
        }}
        style={{
          position: "absolute",
          left,
          top,
          minWidth: 170,
          paddingVertical: 4,
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
          borderColor: theme.colors.border,
          borderWidth: 1,
          opacity: 0.98,
        }}
      >
        {entries.map((entry) => (
          <Pressable
            key={entry.id}
            accessibilityRole="menuitem"
            disabled={entry.disabled}
            onPress={() => {
              onClose();
              entry.onSelect();
            }}
            style={(state: { pressed: boolean; hovered?: boolean }) => ({
              paddingHorizontal: 12,
              paddingVertical: 7,
              backgroundColor: state.pressed || state.hovered === true ? theme.colors.surface2 : "transparent",
              cursor: "pointer" as const,
              opacity: entry.disabled ? 0.45 : 1,
            })}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12,
                color: entry.danger ? theme.colors.statusDanger : theme.colors.foreground,
              }}
            >
              {entry.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Pressable>
  );
}

/** Inline rename field that replaces the row label while open. */
export function RenameField({
  initial,
  onCommit,
  onCancel,
  theme,
}: {
  initial: string;
  onCommit(value: string): void;
  onCancel(): void;
  theme: PluginSidebarViewProps["theme"];
}) {
  const [value, setValue] = useState(initial);
  const submit = useCallback(() => {
    const next = value.trim();
    if (next && next !== initial) onCommit(next);
    else onCancel();
  }, [initial, onCancel, onCommit, value]);
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
      <TextInputLike value={value} onChange={setValue} onSubmit={submit} onCancel={onCancel} theme={theme} />
    </View>
  );
}

function TextInputLike({
  value,
  onChange,
  onSubmit,
  onCancel,
  theme,
}: {
  value: string;
  onChange(value: string): void;
  onSubmit(): void;
  onCancel(): void;
  theme: PluginSidebarViewProps["theme"];
}) {
  const ref = useRef<ComponentRef<typeof TextInput> | null>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [ref]);
  return (
    <TextInput
      ref={ref}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      onBlur={onSubmit}
      returnKeyType="done"
      selectTextOnFocus
      style={{
        flex: 1,
        fontSize: 12,
        color: theme.colors.foreground,
        backgroundColor: theme.colors.surface0,
        borderColor: theme.colors.accent,
        borderWidth: 1,
        borderRadius: 5,
        paddingHorizontal: 6,
        paddingVertical: 2,
      }}
    />
  );
}

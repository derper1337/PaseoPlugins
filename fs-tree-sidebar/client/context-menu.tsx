import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import type { ContainerMetrics, ContextPosition } from "./web";

export type MenuTargetKind = "root" | "directory" | "file";

export interface MenuTarget {
  name: string;
  path: string;
  kind: MenuTargetKind;
}

interface ContextMenuProps {
  theme: PluginTheme;
  target: MenuTarget;
  /** Directory that New file / New folder target: the entry itself for dirs, its parent for files. */
  parent: string;
  /** Viewport position of the right-click; `null` on native, where the card is bottom-anchored. */
  placement: ContextPosition | null;
  container: ContainerMetrics | null;
  onClose: () => void;
  onOpen: () => void;
  onSetRoot: () => void;
  onCreate: (name: string, kind: "file" | "directory") => Promise<void>;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

type Mode = "menu" | "new-file" | "new-folder" | "rename" | "confirm-delete";

const MENU_WIDTH = 180;
const ROW_HEIGHT = 28;
/** Rough card heights for vertical clamping, per mode. */
const CARD_HEIGHT: Record<Mode, number> = {
  menu: 150,
  "new-file": 96,
  "new-folder": 96,
  rename: 96,
  "confirm-delete": 100,
};

/**
 * The right-click (desktop web) / long-press (native) menu for one tree row. Renders as an
 * overlay inside the sidebar view: a backdrop that closes on press plus a small action card.
 * Name-entry modes (create/rename) and the delete confirmation live in the same card, so no
 * separate modal is needed.
 */
export function ContextMenu({
  theme,
  target,
  parent,
  placement,
  container,
  onClose,
  onOpen,
  onSetRoot,
  onCreate,
  onRename,
  onDelete,
}: ContextMenuProps) {
  const colors = theme.colors;
  const fontSmall = theme.fontSize?.sm ?? 11;
  const [mode, setMode] = useState<Mode>("menu");
  const [nameDraft, setNameDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  // Entering a name-entry mode focuses the field once; the draft resets when the mode changes.
  useEffect(() => {
    if (mode !== "menu" && mode !== "confirm-delete") {
      inputRef.current?.focus();
    }
    if (mode === "rename") setNameDraft(target.name);
  }, [mode, target.name]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const items = useMemo(() => {
    const list: { key: string; label: string; icon: string; danger?: boolean; press: () => void }[] =
      [];
    if (target.kind === "file") {
      list.push({ key: "open", label: "Open", icon: "SquareArrowOutUpRight", press: onOpen });
    }
    if (target.kind === "directory") {
      list.push({ key: "root", label: "Set as root", icon: "FolderTree", press: onSetRoot });
    }
    if (target.kind !== "file") {
      list.push({ key: "new-file", label: "New file…", icon: "FilePlus", press: () => setMode("new-file") });
      list.push({
        key: "new-folder",
        label: "New folder…",
        icon: "FolderPlus",
        press: () => setMode("new-folder"),
      });
    }
    if (target.kind !== "root") {
      list.push({ key: "rename", label: "Rename…", icon: "TextCursorInput", press: () => setMode("rename") });
      list.push({
        key: "delete",
        label: "Delete…",
        icon: "Trash2",
        danger: true,
        press: () => setMode("confirm-delete"),
      });
    }
    return list;
  }, [onOpen, onSetRoot, target.kind]);

  const cardStyle = useMemo(() => {
    const base: { position: "absolute"; left?: number; right?: number; top?: number; bottom?: number; width?: number } = {
      position: "absolute",
    };
    if (placement && container) {
      const maxX = Math.max(4, container.width - MENU_WIDTH - 4);
      const maxY = Math.max(4, container.height - CARD_HEIGHT[mode] - 4);
      base.left = Math.min(Math.max(placement.x - container.left, 4), maxX);
      base.top = Math.min(Math.max(placement.y - container.top, 4), maxY);
      base.width = MENU_WIDTH;
    } else {
      // Native (long-press) or unmeasured container: anchor above the bottom edge.
      base.left = 8;
      base.right = 8;
      base.bottom = 12;
    }
    return base;
  }, [container, mode, placement]);

  const inputRow = (
    label: string,
    submitLabel: string,
    submit: () => Promise<void>,
  ) => (
    <View style={{ paddingHorizontal: 8, paddingTop: 4 }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: fontSmall }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 4 }}>
        <TextInput
          value={nameDraft}
          onChangeText={setNameDraft}
          onSubmitEditing={busy ? undefined : submit}
          placeholder="name"
          placeholderTextColor={colors.foregroundMuted}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          ref={inputRef}
          style={{
            flex: 1,
            minWidth: 0,
            height: 26,
            paddingHorizontal: 6,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: colors.border,
            color: colors.foreground,
            fontSize: fontSmall,
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={submitLabel}
          onPress={busy ? undefined : submit}
          hitSlop={4}
          disabled={busy}
        >
          <Icon
            name={busy ? "LoaderCircle" : "CornerDownLeft"}
            size={14}
            color={busy ? colors.foregroundMuted : colors.accent ?? colors.foreground}
          />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 10 }}
      accessibilityViewIsModal
    >
      {/* Backdrop: any press outside the card closes the menu. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close menu"
        onPress={onClose}
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View
        style={{
          ...cardStyle,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface1,
          paddingVertical: 4,
          shadowColor: "#000000",
          shadowOpacity: 0.25,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 6,
        }}
      >
        {mode === "menu" ? (
          items.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={item.press}
              style={({ pressed }) => ({
                height: ROW_HEIGHT,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 10,
                backgroundColor: pressed ? colors.surface2 : "transparent",
              })}
            >
              <Icon
                name={item.icon}
                size={13}
                color={item.danger ? colors.statusDanger : colors.foregroundMuted}
              />
              <Text
                style={{
                  color: item.danger ? colors.statusDanger : colors.foreground,
                  fontSize: fontSmall,
                  flexShrink: 1,
                }}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </Pressable>
          ))
        ) : mode === "new-file" ? (
          inputRow(`New file in ${parent}`, "Create file", () =>
            run(async () => {
              await onCreate(nameDraft.trim(), "file");
            }),
          )
        ) : mode === "new-folder" ? (
          inputRow(`New folder in ${parent}`, "Create folder", () =>
            run(async () => {
              await onCreate(nameDraft.trim(), "directory");
            }),
          )
        ) : mode === "rename" ? (
          inputRow(`Rename ${target.name}`, "Rename", () =>
            run(async () => {
              await onRename(nameDraft.trim());
            }),
          )
        ) : (
          <View style={{ paddingHorizontal: 10, paddingTop: 6, gap: 6 }}>
            <Text
              numberOfLines={2}
              style={{ color: colors.foreground, fontSize: fontSmall }}
            >
              Delete “{target.name}”
              {target.kind !== "file" ? " and everything inside?" : "?"}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel delete"
                onPress={onClose}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.surface2 : "transparent",
                })}
              >
                <Text style={{ color: colors.foregroundMuted, fontSize: fontSmall }}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm delete"
                onPress={busy ? undefined : () => run(onDelete)}
                disabled={busy}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: pressed || busy ? colors.statusDanger : colors.statusDanger,
                  opacity: busy ? 0.6 : 1,
                })}
              >
                <Text style={{ color: colors.accentForeground, fontSize: fontSmall }}>
                  {busy ? "Deleting…" : "Delete"}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

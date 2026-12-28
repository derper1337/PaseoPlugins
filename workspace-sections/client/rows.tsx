import { useCallback, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, ProjectIcon } from "@getpaseo/plugin/client/ui";
import {
  useProject,
  useWorkspace,
  type PluginSidebarViewProps,
  type WorkspaceRef,
  type ProjectRef,
} from "@getpaseo/plugin/client";
import type { WorkspaceIndicator } from "@getpaseo/plugin";
import type { Section } from "../shared/layout";

const rowStyle = {
  minHeight: 28,
  paddingHorizontal: 12,
  paddingVertical: 4,
  justifyContent: "center",
} as const;

export function Heading({ title, view }: { title: string; view: PluginSidebarViewProps }) {
  const style = useMemo(
    () => ({
      color: view.theme.colors.foregroundMuted,
      fontSize: 11,
      paddingHorizontal: 12,
      paddingTop: 12,
      paddingBottom: 4,
    }),
    [view.theme],
  );
  return (
    <Text accessibilityRole="header" style={style}>
      {title}
    </Text>
  );
}

const indicatorColor: Record<WorkspaceIndicator, string> = {
  running: "accent",
  waiting: "accent",
  needs_input: "statusWarning",
  attention: "statusWarning",
  failed: "statusDanger",
  done: "statusSuccess",
};

export function WorkspaceRow({
  reference,
  view,
  onLongPress,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  onLongPress?: () => void;
}) {
  const workspace = useWorkspace(reference);
  const open = useCallback(
    () => view.navigation.openWorkspace(reference),
    [view.navigation, reference],
  );
  const style = useMemo(
    () => ({ color: view.theme.colors.foreground, fontSize: 12, lineHeight: 16 }),
    [view.theme],
  );
  const dot = useMemo(() => {
    if (!workspace) return undefined;
    const color =
      view.theme.colors[indicatorColor[workspace.indicator] as keyof typeof view.theme.colors];
    return color ? (
      <View
        accessibilityLabel={workspace.indicatorLabel ?? undefined}
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: color,
          marginRight: 6,
        }}
      />
    ) : null;
  }, [workspace, view.theme]);
  const background = useMemo(
    () => ({
      ...rowStyle,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      backgroundColor:
        view.active.workspace?.key === reference.key ? view.theme.colors.surface2 : undefined,
    }),
    [view.active.workspace, view.theme, reference],
  );
  if (!workspace) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${workspace.title ?? workspace.name}`}
      onPress={open}
      onLongPress={onLongPress}
      style={background}
    >
      {dot}
      <Text numberOfLines={1} style={style}>
        {workspace.title ?? workspace.name}
      </Text>
    </Pressable>
  );
}

export function ProjectHeading({
  reference,
  view,
}: {
  reference: ProjectRef;
  view: PluginSidebarViewProps;
}) {
  const project = useProject(reference);
  const open = useCallback(
    () => view.navigation.openProject(reference),
    [view.navigation, reference],
  );
  const label = useMemo(
    () => ({ color: view.theme.colors.foregroundMuted, fontSize: 11, paddingHorizontal: 12 }),
    [view.theme],
  );
  if (!project) return null;
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingTop: 8 }}>
        <ProjectIcon project={reference} displayName={project.displayName} size={12} />
        <Text accessibilityRole="header" style={{ ...label, paddingLeft: 4 }}>
          {project.displayName}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`New workspace in ${project.displayName}`}
        onPress={open}
      >
        <Heading title="+ New workspace" view={view} />
      </Pressable>
    </View>
  );
}

export function SectionHeader({
  section,
  collapsed,
  count,
  onToggle,
  view,
}: {
  section: Pick<Section, "title" | "icon">;
  collapsed: boolean;
  count: number;
  onToggle: () => void;
  view: PluginSidebarViewProps;
}) {
  const style = useMemo(
    () => ({
      color: view.theme.colors.foreground,
      fontSize: 12,
      fontWeight: "600" as const,
      paddingHorizontal: 12,
      paddingVertical: 6,
    }),
    [view.theme],
  );
  const iconColor = view.theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Toggle section ${section.title}`}
      onPress={onToggle}
      style={{
        ...rowStyle,
        flexDirection: "row",
        alignItems: "center",
        minHeight: 32,
      }}
    >
      <Text style={{ ...style, paddingHorizontal: 0, paddingRight: 6, fontSize: 10 }}>
        {collapsed ? "▸" : "▾"}
      </Text>
      {section.icon ? <Icon name={section.icon} size={13} color={iconColor} /> : null}
      <Text numberOfLines={1} style={style}>
        {section.title}
      </Text>
      <Text style={{ color: iconColor, fontSize: 11 }}>{count > 0 ? count : ""}</Text>
    </Pressable>
  );
}

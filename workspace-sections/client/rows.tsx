import { useCallback, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, ProjectIcon } from "@getpaseo/plugin/client/ui";
import {
  useProject,
  useProjects,
  useWorkspace,
  type PluginSidebarViewProps,
  type WorkspaceRef,
  type ProjectRef,
} from "@getpaseo/plugin/client";
import type { Section } from "../shared/layout";
import {
  DropZone,
  samePayload,
  type DragController,
  type DragPayload,
  type DropIndicator,
  type DropTargetInfo,
} from "./drag";
import { StatusDot } from "./status";

/** A divider line with a caption: `──── ▾ icon Title 3 ────`. Draggable; optionally a drop zone. */
export function DividerHeader({
  title,
  icon,
  collapsed,
  count,
  onToggle,
  view,
  controller,
  dragPayload,
  zone,
  showCount = true,
}: {
  title: string;
  icon?: string;
  collapsed: boolean;
  count: number;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  controller: DragController;
  dragPayload: DragPayload | null;
  zone: { key: string; info: DropTargetInfo } | null;
  showCount?: boolean;
}) {
  const theme = view.theme;
  const dragging =
    dragPayload && controller.drag?.active
      ? samePayload(dragPayload, controller.drag.payload)
      : false;
  const indicator: DropIndicator = (() => {
    if (!zone || !controller.drag?.active) return "none";
    if (controller.activeDrop?.key !== zone.key) return "none";
    if (controller.drag.payload.kind === "workspace") return "tint";
    return controller.activeDrop.half === "before" ? "top" : "bottom";
  })();
  const caption = useMemo(
    () => ({
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 3,
    }),
    [],
  );
  const line = useMemo(() => ({ flex: 1, height: 1, backgroundColor: theme.colors.border }), [theme]);
  const label = useMemo(
    () => ({
      color: theme.colors.foreground,
      fontSize: 12,
      fontWeight: "600" as const,
    }),
    [theme],
  );
  const counter = useMemo(() => ({ color: theme.colors.foregroundMuted, fontSize: 11 }), [theme]);
  const content = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Toggle section ${title}`}
      onPress={onToggle}
      style={(state: { pressed: boolean; hovered?: boolean }) => {
        const hovered = state.hovered === true;
        return ({
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 2,
          borderRadius: 6,
          backgroundColor: state.pressed || hovered ? theme.colors.surface1 : "transparent",
          cursor: "pointer" as const,
          opacity: dragging ? 0.5 : 1,
        });
      }}
    >
      <View style={line} />
      <View style={caption}>
        <Icon
          name={collapsed ? "ChevronRight" : "ChevronDown"}
          size={12}
          color={theme.colors.foregroundMuted}
        />
        {icon ? <Icon name={icon} size={13} color={theme.colors.foregroundMuted} /> : null}
        <Text numberOfLines={1} style={label}>
          {title}
        </Text>
        {showCount && count > 0 ? <Text style={counter}>{count}</Text> : null}
      </View>
      <View style={line} />
    </Pressable>
  );
  const handleProps = dragPayload
    ? controller.handles(dragPayload, { disabled: view.layout.compact })
    : undefined;
  const body = handleProps ? (
    <View {...handleProps} style={{ cursor: "pointer" as const }}>
      {content}
    </View>
  ) : (
    content
  );
  if (!zone) return <View style={{ paddingVertical: 2, paddingHorizontal: 8 }}>{body}</View>;
  return (
    <DropZone
      controller={controller}
      zoneKey={zone.key}
      info={zone.info}
      indicator={indicator}
      accent={theme.colors.accent}
      tint={theme.colors.surface1}
      style={{ paddingVertical: 2, paddingHorizontal: 8 }}
    >
      {body}
    </DropZone>
  );
}

/** Faint grip handle on the row's right edge; press it and move to start a drag. */
function Grip({
  controller,
  payload,
  disabled,
  view,
}: {
  controller: DragController;
  payload: DragPayload;
  disabled: boolean;
  view: PluginSidebarViewProps;
}) {
  const handleProps = controller.handles(payload, { disabled });
  return (
    <View
      {...handleProps}
      style={{
        paddingHorizontal: 5,
        paddingVertical: 7,
        opacity: 0.35,
        cursor: "pointer" as const,
      }}
    >
      <Icon name="GripVertical" size={12} color={view.theme.colors.foregroundMuted} />
    </View>
  );
}

export function WorkspaceRow({
  reference,
  view,
  controller,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  controller: DragController;
}) {
  const workspace = useWorkspace(reference);
  const open = useCallback(
    () => view.navigation.openWorkspace(reference),
    [view.navigation, reference],
  );
  const label = workspace?.title ?? workspace?.name ?? reference.id;
  const theme = view.theme;
  const style = useMemo(
    () => ({ color: theme.colors.foreground, fontSize: 12, lineHeight: 16 }),
    [theme],
  );
  const handleProps = controller.handles(
    { kind: "workspace", ref: reference, label },
    { disabled: view.layout.compact },
  );
  const dragging =
    controller.drag?.active &&
    samePayload({ kind: "workspace", ref: reference, label }, controller.drag.payload);
  const row = useMemo(
    () => ({
      minHeight: 28,
      paddingVertical: 4,
      paddingLeft: 12,
      paddingRight: 2,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      borderRadius: 6,
    }),
    [],
  );
  if (!workspace) return null;
  const active = view.active.workspace?.key === reference.key;
  return (
    <View {...handleProps} style={{ flexDirection: "row", alignItems: "center", opacity: dragging ? 0.45 : 1 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${label}`}
        onPress={open}
        style={(state: { pressed: boolean; hovered?: boolean }) => [
          row,
          {
            backgroundColor: active
              ? theme.colors.surface2
              : state.pressed || state.hovered === true
                ? theme.colors.surface1
                : "transparent",
            cursor: "pointer" as const,
          },
        ]}
      >
        {workspace.indicator ? <StatusDot indicator={workspace.indicator} theme={theme} /> : null}
        <Text numberOfLines={1} style={style}>
          {label}
        </Text>
      </Pressable>
      <Grip
        controller={controller}
        payload={{ kind: "workspace", ref: reference, label }}
        disabled={view.layout.compact}
        view={view}
      />
    </View>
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
  const labelStyle = useMemo(
    () => ({
      color: view.theme.colors.foregroundMuted,
      fontSize: 11,
      fontWeight: "600" as const,
    }),
    [view.theme],
  );
  if (!project) return null;
  return (
    <View>
      <Pressable
        accessibilityRole="header"
        accessibilityLabel={`Project ${project.displayName}`}
        onPress={open}
        style={(state: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingLeft: 12,
          paddingRight: 8,
          paddingTop: 6,
          paddingBottom: 2,
          borderRadius: 6,
          backgroundColor: state.hovered === true ? view.theme.colors.surface1 : "transparent",
          cursor: "pointer" as const,
        })}
      >
        <ProjectIcon project={reference} displayName={project.displayName} size={12} />
        <Text numberOfLines={1} style={labelStyle}>
          {project.displayName}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`New workspace in ${project.displayName}`}
        onPress={open}
        style={(state: { pressed: boolean; hovered?: boolean }) => ({
          borderRadius: 6,
          backgroundColor: state.hovered === true ? view.theme.colors.surface1 : "transparent",
          cursor: "pointer" as const,
        })}
      >
        <Heading title="+ New workspace" view={view} />
      </Pressable>
    </View>
  );
}

export function Heading({ title, view }: { title: string; view: PluginSidebarViewProps }) {
  const style = useMemo(
    () => ({
      color: view.theme.colors.foregroundMuted,
      fontSize: 11,
      paddingHorizontal: 12,
      paddingTop: 4,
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

export function Rows({
  items,
  view,
  controller,
}: {
  items: readonly WorkspaceRef[];
  view: PluginSidebarViewProps;
  controller: DragController;
}) {
  return (
    <>
      {items.map((reference) => (
        <WorkspaceRow key={reference.key} reference={reference} view={view} controller={controller} />
      ))}
    </>
  );
}

/** Resolve a project heading from a group key, falling back to plain text. */
export function ProjectGroupHeading({
  projectKey,
  title,
  view,
}: {
  projectKey: string;
  title: string | null;
  view: PluginSidebarViewProps;
}) {
  const projects = useProjects({ orderBy: "displayName" });
  const reference = useMemo(
    () => projects.find((project) => project.key === projectKey) ?? null,
    [projects, projectKey],
  );
  if (reference) return <ProjectHeading reference={reference} view={view} />;
  return <Heading title={title ?? projectKey} view={view} />;
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, View, type GestureResponderEvent } from "react-native";
import { Icon, ProjectIcon } from "@getpaseo/plugin/client/ui";
import {
  useAgent,
  useAgents,
  usePaseo,
  useProject,
  useProjects,
  useWorkspace,
  useWorkspaces,
  type AgentRef,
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
import { AgentStatusDot, StatusDot, StatusTriangle, attentionOf, projectAttention, type Attention } from "./status";
import { RenameField } from "./menu";
import { attachContextMenu } from "./web";
import { pointerPosition } from "./drag";

/** A divider line with a caption: `──── ▾ icon Title 3 ────`. Draggable; optionally a drop zone. */
/**
 * Press handler for a header that doubles as a drag handle. Outside compact layout the drag
 * responder owns the gesture and reports taps through `onTap`, so this handler serves compact
 * layout, the keyboard and assistive clicks (detail 0) only — one click never toggles twice.
 * RNW hands the keyboard path the native KeyboardEvent itself, without `nativeEvent`.
 */
function headerPress(onActivate: () => void, compact: boolean, handleOwnsGesture: boolean) {
  return (event: GestureResponderEvent) => {
    const native = (event.nativeEvent ?? event) as { type?: string; detail?: number };
    if (!handleOwnsGesture || compact || native.type === "keyup" || native.detail === 0) onActivate();
  };
}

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
  indicator,
  onContextMenu,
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
  /** Computed by the caller from the controller's active drop. */
  indicator: DropIndicator;
  /** Right-click on the divider line opens a section menu (null for the built-in Pinned header). */
  onContextMenu?: ((at: { x: number; y: number }) => void) | null;
  showCount?: boolean;
}) {
  const theme = view.theme;
  const dragging =
    dragPayload && controller.drag?.active
      ? samePayload(dragPayload, controller.drag.payload)
      : false;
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
  // Without a drag handle the Pressable is the header's only interactive element and carries its
  // role; with one, the wrapping View does, and a button must not nest in a button.
  const headerRole = dragPayload
    ? {}
    : { accessibilityRole: "button" as const, accessibilityLabel: `Toggle section ${title}`, accessibilityState: { expanded: !collapsed } };
  const content = (
    <Pressable
      {...headerRole}
      onPress={headerPress(onToggle, view.layout.compact, dragPayload != null)}
      style={(state: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 2,
        borderRadius: 6,
        backgroundColor: state.hovered === true ? theme.colors.surface1 : "transparent",
        cursor: "pointer" as const,
        opacity: dragging ? 0.5 : 1,
      })}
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
    ? controller.ownHandles(dragPayload, { disabled: view.layout.compact, onTap: onToggle })
    : undefined;
  // Right-click on the divider: same DOM-level listener as rows, so Electron's menu never appears.
  const headerRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => {
    const node = headerRef.current;
    if (!node || !attachContextMenu || !onContextMenu) return;
    return attachContextMenu(node, onContextMenu);
  }, [onContextMenu]);
  const body = handleProps ? (
    <View
      {...handleProps}
      ref={headerRef}
      testID={`divider-${title.replace(/\s+/g, "-")}`}
      accessibilityRole="button"
      accessibilityLabel={`Toggle section ${title}`}
      accessibilityState={{ expanded: !collapsed }}
      style={{ cursor: "pointer" as const }}
    >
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

/** Human label for a workspace: custom title, else name, else id. Auto-generated slug names
 *  (like "s-mysbb…" that orchestration gives restored/archived workspaces) are shown as unnamed. */
function displayLabel(workspace: { title: string | null; name: string } | null, id: string): string {
  if (!workspace) return "…";
  if (workspace.title) return workspace.title;
  const name = workspace.name;
  if (!name || /^s-[a-z0-9]{5,}$/i.test(name) || /^[a-z0-9]{8,}$/i.test(name)) return "Без названия";
  return name;
}

/** One row per session: the workspace name, with its agent's live status. Drag anywhere on the row. */
export function WorkspaceRow({
  reference,
  view,
  controller,
  openMenu,
  closeMenu,
  renamingId = null,
  onRenameEnd,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  controller: DragController;
  openMenu: (reference: WorkspaceRef, at: { x: number; y: number }) => void;
  closeMenu?: () => void;
  renamingId?: string | null;
  onRenameEnd?: () => void;
}) {
  const workspace = useWorkspace(reference);
  const agents = useAgents({ where: (agent) => agent.workspace.key === reference.key });
  const agentRef = agents[0];
  const [isRunning, setRunning] = useState(false);
  const [localRenaming, setLocalRenaming] = useState(false);
  const renaming = localRenaming || renamingId === reference.key;
  const setRenaming = (on: boolean) => {
    setLocalRenaming(on);
    if (!on) onRenameEnd?.();
  };
  const paseo = usePaseo();
  const [archiveError, setArchiveError] = useState<string | null>(null);
  // Press arbitration. Outside compact layout the drag responder owns every gesture on the row
  // (capture phase), so it reports taps through `onTap`; the Pressable's own `onPress` then serves
  // compact layout, the keyboard and assistive clicks (detail 0) only — a mouse click would otherwise
  // open the session twice. A long press is a `contextmenu` with the primary button: the release that
  // follows must not count as a tap, so the next open attempt is swallowed once. A fresh primary
  // pointerdown clears that, so a swallow can never outlive the gesture (and never eats a later tap).
  const swallowOpenUntil = useRef(0);
  const pointerType = useRef("mouse");
  const open = useCallback(() => {
    if (swallowOpenUntil.current !== 0) {
      swallowOpenUntil.current = 0;
      return;
    }
    view.navigation.openWorkspace(reference);
  }, [view.navigation, reference]);
  // Middle-click: archive the session's workspace. Running sessions are left alone so a stray
  // click never kills live work. A blocked archive (warnings) surfaces its message under the row.
  const archive = useCallback(() => {
    if (isRunning) return;
    setArchiveError(null);
    void paseo.workspaces
      .ref(reference)
      .archive()
      .then((result: { archivedAt: string | null; error?: string | null }) => {
        if (result.archivedAt == null) setArchiveError(result.error ?? "Archive blocked");
      })
      .catch((error: unknown) => {
        setArchiveError(error instanceof Error ? error.message : String(error));
      });
  }, [isRunning, paseo, reference]);

  // Middle button archives. Handled on pointerdown and cancelled for the browser, otherwise
  // Chromium turns the press into its autoscroll gesture and the row never sees a click.
  const onPointerDown = useCallback(
    (event: {
      preventDefault?: () => void;
      nativeEvent: { button?: number; pointerType?: string; preventDefault?: () => void };
    }) => {
      const button = event.nativeEvent.button;
      if (event.nativeEvent.pointerType) pointerType.current = event.nativeEvent.pointerType;
      if (button === 0) {
        swallowOpenUntil.current = 0;
        closeMenu?.();
        return;
      }
      if (button !== 1) return;
      event.preventDefault?.();
      event.nativeEvent.preventDefault?.();
      archive();
    },
    [archive, closeMenu],
  );
  // Context menu: a `contextmenu` listener on the row's own DOM node. It must stop propagation,
  // otherwise the event reaches the Electron shell, which shows its native Copy/Paste menu. It also
  // covers touch and pen long presses wherever the browser emits `contextmenu` for them, including
  // layouts where the Pressable never gets the responder and RNW's own long-press timer never runs.
  const rowRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => {
    const node = rowRef.current;
    if (!node || !attachContextMenu) return;
    const detach = attachContextMenu(node, (position, button) => {
      // Not a right mouse click: the pointer is still down and its release must not open the session.
      if (button !== 2 || pointerType.current === "touch") swallowOpenUntil.current = Date.now();
      openMenu(reference, position);
    });
    return detach;
  }, [openMenu, reference]);
  // Long press where RNW owns the gesture (compact layout): its native event is the touchstart, so the
  // position lives on the touch, not on the event.
  // RNW is inconsistent about what it hands `onLongPress`/`onPress`: the responder and click paths
  // pass a synthetic event, the keyboard path the native KeyboardEvent itself.
  const longPress = useCallback(
    (event: { nativeEvent?: unknown }) => openMenu(reference, pointerPosition(event.nativeEvent ?? event)),
    [openMenu, reference],
  );
  const press = useCallback(
    (event: GestureResponderEvent) => {
      const native = (event.nativeEvent ?? event) as { type?: string; detail?: number };
      if (view.layout.compact || native.type === "keyup" || native.detail === 0) open();
    },
    [view.layout.compact, open],
  );
  const label = displayLabel(workspace, reference.id);
  const theme = view.theme;
  const style = useMemo(
    () => ({ color: theme.colors.foreground, fontSize: 12, lineHeight: 16, flex: 1 }),
    [theme],
  );
  const payload = useMemo<DragPayload>(
    () => ({ kind: "workspace", ref: reference, label }),
    [reference, label],
  );
  const handleProps = controller.ownHandles(payload, { disabled: view.layout.compact, onTap: open });
  const dragging = controller.drag?.active && samePayload(payload, controller.drag.payload);
  const row = useMemo(
    () => ({
      minHeight: 28,
      paddingVertical: 4,
      paddingLeft: 34,
      paddingRight: 12,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      borderRadius: 6,
      flexGrow: 1,
      flexBasis: "auto" as const,
      alignSelf: "stretch" as const,
      // A long press must not start a text selection (the browser would show its own copy menu).
      userSelect: "none" as const,
    }),
    [],
  );
  if (!workspace) return null;
  const active = view.active.workspace?.key === reference.key;
  return (
    <View
      {...handleProps}
      {...({ onPointerDown } as object)}
      ref={rowRef}
      testID={`ws-${reference.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Open ${label}`}
      style={{ flexDirection: "row", alignItems: "center", opacity: dragging ? 0.45 : 1, flexGrow: 1 }}
    >
      <Pressable
        onPress={press}
        onLongPress={longPress}
        style={(state: { pressed: boolean; hovered?: boolean }) => [
          row,
          {
            backgroundColor: active
              ? theme.colors.surface2
              : state.hovered === true
                ? theme.colors.surface1
                : "transparent",
            cursor: "pointer" as const,
          },
        ]}
      >
        {agentRef ? (
          <AgentMarker agentRef={agentRef} theme={theme} onRunning={setRunning} />
        ) : workspace.indicator ? (
          <StatusDot indicator={workspace.indicator} theme={theme} />
        ) : null}
        {renaming ? (
          <RenameField
            initial={workspace.title ?? workspace.name}
            theme={theme}
            onCommit={(value) => {
              setRenaming(false);
              void paseo.workspaces.ref(reference).setTitle(value);
            }}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <Text numberOfLines={1} style={style}>
            {label}
          </Text>
        )}
      </Pressable>
      {archiveError ? (
        <Text numberOfLines={2} style={{ color: theme.colors.statusDanger, fontSize: 11, flex: 1 }}>
          {archiveError}
        </Text>
      ) : null}
    </View>
  );
}

function AgentMarker({
  agentRef,
  theme,
  onRunning,
}: {
  agentRef: AgentRef;
  theme: PluginSidebarViewProps["theme"];
  onRunning: (running: boolean) => void;
}) {
  const agent = useAgent(agentRef);
  const isRunning = agent?.status === "running" || agent?.status === "initializing";
  useEffect(() => onRunning(isRunning), [isRunning, onRunning]);
  if (!agent) return null;
  return <AgentStatusDot agent={agent} theme={theme} />;
}

/**
 * Reads one agent's attention and reports it up from a layout effect, so the parent's aggregate
 * is complete before the browser paints — no flash of a stale marker on mount.
 */
function AgentAttention({ agentRef, onReport }: { agentRef: AgentRef; onReport: (key: string, state: Attention) => void }) {
  const agent = useAgent(agentRef);
  const state = agent ? attentionOf(agent) : null;
  useLayoutEffect(() => {
    if (state) onReport(agentRef.key, state);
  }, [agentRef.key, state, onReport]);
  return null;
}

/**
 * Project header triangle: one state for every session of the project — in every divider, pinned
 * or not — each read the way its row reads it: the workspace's main agent. The aggregate is taken
 * over the current agent list only, so a session that leaves never leaves its state behind.
 */
function ProjectTriangle({ projectKey, collapsed, theme }: { projectKey: string; collapsed: boolean; theme: PluginSidebarViewProps["theme"] }) {
  const members = useWorkspaces({ where: (workspace) => workspace.project?.key === projectKey });
  const memberKeys = useMemo(() => new Set(members.map((member) => member.key)), [members]);
  const agents = useAgents({ where: (agent) => !agent.parentAgent && memberKeys.has(agent.workspace.key) });
  const [states, setStates] = useState<Readonly<Record<string, Attention>>>({});
  const report = useCallback((key: string, state: Attention) => {
    setStates((prev) => (prev[key] === state ? prev : { ...prev, [key]: state }));
  }, []);
  const attention = useMemo(
    () => projectAttention(agents.map((agent) => states[agent.key]).filter((state): state is Attention => state !== undefined)),
    [agents, states],
  );
  return (
    <>
      {agents.map((agent) => (
        <AgentAttention key={agent.key} agentRef={agent} onReport={report} />
      ))}
      <StatusTriangle attention={attention} collapsed={collapsed} theme={theme} />
    </>
  );
}

/**
 * Project header: press toggles the session list (animated by the caller); between the name and
 * the edge sits the per-project sort button (opens a menu); "+" at the far right creates a workspace.
 */
export function ProjectHeading({
  reference,
  view,
  sorting,
  collapsed,
  onToggle,
  onSort,
  controller,
  dragPayload,
}: {
  reference: ProjectRef;
  view: PluginSidebarViewProps;
  sorting: "manual" | "name" | "last";
  collapsed: boolean;
  onToggle: () => void;
  /** Receives the right-click / button position in window coordinates to anchor the sort menu. */
  onSort: (at: { x: number; y: number }) => void;
  /** Drag controller: dragging the header moves the whole project. */
  controller: DragController | null;
  dragPayload: DragPayload | null;
}) {
  const project = useProject(reference);
  const open = useCallback(
    () => view.navigation.openProject(reference),
    [view.navigation, reference],
  );
  const theme = view.theme;
  const labelStyle = useMemo(
    () => ({ color: theme.colors.foreground, fontSize: 13, fontWeight: "700" as const, flex: 1 }),
    [theme],
  );
  // The sort button opens the plugin menu on press; its DOM node also swallows `contextmenu`
  // so a right-click there never reaches Electron's native menu.
  const sortRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => {
    const node = sortRef.current;
    if (!node || !attachContextMenu) return;
    return attachContextMenu(node, onSort);
  }, [onSort]);
  if (!project) return null;
  const icon = { manual: "GripVertical", name: "ArrowDownAZ", last: "History" }[sorting];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 4 }}>
      <View
        {...(controller && dragPayload
          ? controller.ownHandles(dragPayload, { disabled: view.layout.compact, onTap: onToggle })
          : {})}
        style={{ flex: 1, cursor: (controller && dragPayload ? "grab" : "pointer") as "pointer" }}
      >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${collapsed ? "Expand" : "Collapse"} ${project.displayName}`}
        accessibilityState={{ expanded: !collapsed }}
        onPress={headerPress(onToggle, view.layout.compact, controller != null && dragPayload != null)}
        style={(state: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          flex: 1,
          paddingLeft: 8,
          paddingRight: 6,
          paddingTop: 8,
          paddingBottom: 4,
          borderRadius: 6,
          backgroundColor: state.pressed || state.hovered === true ? theme.colors.surface1 : "transparent",
          cursor: "pointer" as const,
        })}
      >
        {/* The triangle replaces the chevron: it toggles the list and carries the project's status. */}
        <ProjectTriangle projectKey={reference.key} collapsed={collapsed} theme={theme} />
        <ProjectIcon project={reference} displayName={project.displayName} size={14} />
        <Text numberOfLines={1} style={labelStyle}>
          {project.displayName}
        </Text>
      </Pressable>
      </View>
      <View ref={sortRef} style={{ flexDirection: "row" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sort ${project.displayName}: ${sorting}`}
          onPress={() => {
            const node = sortRef.current as unknown as { getBoundingClientRect?: () => { right: number; bottom: number } } | null;
            const rect = node?.getBoundingClientRect?.();
            onSort(rect ? { x: Math.max(6, rect.right - 150), y: rect.bottom + 2 } : { x: 0, y: 0 });
          }}
          style={(state: { pressed: boolean; hovered?: boolean }) => ({
            paddingHorizontal: 6,
            paddingVertical: 5,
            borderRadius: 6,
            backgroundColor: state.pressed || state.hovered === true ? theme.colors.surface2 : "transparent",
            cursor: "pointer" as const,
          })}
        >
          <Icon name={icon} size={13} color={theme.colors.foregroundMuted} />
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`New workspace in ${project.displayName}`}
        onPress={open}
        style={(state: { pressed: boolean; hovered?: boolean }) => ({
          paddingHorizontal: 7,
          paddingVertical: 5,
          borderRadius: 6,
          backgroundColor: state.pressed || state.hovered === true ? theme.colors.surface2 : "transparent",
          cursor: "pointer" as const,
        })}
      >
        <Icon name="Plus" size={13} color={theme.colors.foregroundMuted} />
      </Pressable>
    </View>
  );
}

export function Heading({ title, view, inset = false }: { title: string; view: PluginSidebarViewProps; inset?: boolean }) {
  const style = useMemo(
    () => ({
      color: view.theme.colors.foregroundMuted,
      fontSize: 11,
      paddingLeft: inset ? 34 : 12,
      paddingRight: 12,
      paddingTop: 4,
      paddingBottom: 4,
    }),
    [view.theme, inset],
  );
  return (
    <Text accessibilityRole="header" style={style}>
      {title}
    </Text>
  );
}

export type SortKey = "name" | "last";

export function Rows({
  items,
  view,
  controller,
  ordered = false,
  sortKey = null,
  openMenu,
  closeMenu,
  renamingId,
  onRenameEnd,
}: {
  items: readonly WorkspaceRef[];
  view: PluginSidebarViewProps;
  controller: DragController;
  /** When true each row is also an ordering drop zone (drop on the upper/lower half inserts before/after). */
  ordered?: boolean;
  /** Sort by a snapshot field instead of the given order; null keeps the caller's order. */
  sortKey?: SortKey | null;
  openMenu: (reference: WorkspaceRef, at: { x: number; y: number }) => void;
  closeMenu?: () => void;
  renamingId?: string | null;
  onRenameEnd?: () => void;
}) {
  // Sorting needs snapshots: resolve one lightweight key per ref through a child, then order.
  const [keys, setKeys] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!sortKey) return;
    setKeys({});
  }, [sortKey]);
  const orderedItems = useMemo(() => {
    if (!sortKey) return items;
    return [...items].sort((a, b) => {
      const ka = keys[a.key] ?? "";
      const kb = keys[b.key] ?? "";
      if (sortKey === "last") return kb.localeCompare(ka); // newest first
      return ka.localeCompare(kb);
    });
  }, [items, keys, sortKey]);
  const siblings = useMemo(() => orderedItems.map((item) => item.key), [orderedItems]);
  return (
    <>
      {sortKey
        ? items.map((reference) => (
            <SortKeyReader
              key={reference.key}
              reference={reference}
              sortKey={sortKey}
              onKey={(key, value) => setKeys((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }))}
            />
          ))
        : null}
      {orderedItems.map((reference) => (
        <RowDropZone
          key={reference.key}
          controller={controller}
          reference={reference}
          siblings={siblings}
          enabled={ordered}
          view={view}
          openMenu={openMenu}
          closeMenu={closeMenu}
          renamingId={renamingId}
          onRenameEnd={onRenameEnd}
        />
      ))}
    </>
  );
}

/** Reads one snapshot field for sorting; renders nothing. */
function SortKeyReader({
  reference,
  sortKey,
  onKey,
}: {
  reference: WorkspaceRef;
  sortKey: SortKey;
  onKey(key: string, value: string): void;
}) {
  const workspace = useWorkspace(reference);
  useEffect(() => {
    if (!workspace) return;
    const value = sortKey === "last" ? (workspace.lastPromptAt ?? workspace.createdAt ?? "") : (workspace.title ?? workspace.name);
    onKey(reference.key, value);
  }, [workspace, sortKey, reference.key, onKey]);
  return null;
}

function RowDropZone({
  controller,
  reference,
  siblings,
  enabled,
  view,
  openMenu,
  closeMenu,
  renamingId,
  onRenameEnd,
}: {
  controller: DragController;
  reference: WorkspaceRef;
  siblings: readonly string[];
  enabled: boolean;
  view: PluginSidebarViewProps;
  openMenu: (reference: WorkspaceRef, at: { x: number; y: number }) => void;
  closeMenu?: () => void;
  renamingId?: string | null;
  onRenameEnd?: () => void;
}) {
  const zoneKey = `row:${reference.key}`;
  const info = useMemo<DropTargetInfo>(
    () => ({ kind: "row", rowKey: reference.key, siblings }),
    [reference.key, siblings],
  );
  const indicator: DropIndicator = (() => {
    const drop = controller.activeDrop;
    if (!enabled || !controller.drag?.active || !drop || drop.key !== zoneKey) return "none";
    if (controller.drag.payload.kind !== "workspace") return "none";
    return drop.half === "before" ? "top" : "bottom";
  })();
  if (!enabled)
    return (
      <WorkspaceRow
        reference={reference}
        view={view}
        controller={controller}
        openMenu={openMenu}
        closeMenu={closeMenu}
        renamingId={renamingId}
        onRenameEnd={onRenameEnd}
      />
    );
  return (
    <DropZone
      controller={controller}
      zoneKey={zoneKey}
      info={info}
      accepts="workspace"
      priority={0}
      indicator={indicator}
      accent={view.theme.colors.accent}
      tint={view.theme.colors.surface1}
      style={{ borderRadius: 6 }}
    >
      <WorkspaceRow
        reference={reference}
        view={view}
        controller={controller}
        openMenu={openMenu}
        closeMenu={closeMenu}
        renamingId={renamingId}
        onRenameEnd={onRenameEnd}
      />
    </DropZone>
  );
}

export function ProjectGroupHeading({
  projectKey,
  title,
  view,
  sorting,
  collapsed,
  onToggle,
  onSort,
  controller = null,
  dragPayload = null,
}: {
  projectKey: string;
  title: string | null;
  view: PluginSidebarViewProps;
  sorting: "manual" | "name" | "last";
  collapsed: boolean;
  onToggle: () => void;
  onSort: (at: { x: number; y: number }) => void;
  controller?: DragController | null;
  dragPayload?: DragPayload | null;
}) {
  const projects = useProjects({ orderBy: "displayName" });
  const reference = useMemo(
    () => projects.find((project) => project.key === projectKey) ?? null,
    [projects, projectKey],
  );
  if (reference)
    return (
      <ProjectHeading
        reference={reference}
        view={view}
        sorting={sorting}
        collapsed={collapsed}
        onToggle={onToggle}
        onSort={onSort}
        controller={controller}
        dragPayload={dragPayload}
      />
    );
  return <Heading title={title ?? projectKey} view={view} />;
}


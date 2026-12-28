import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import {
  getPaseoClient,
  useHosts,
  usePaseo,
  useSettings,
  useWorkspaces,
  type Group,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { BUILD, SECTION_METADATA_KEY, type Section, layout } from "../shared/layout";
import { DividerHeader, Heading, NewWorkspaceRow, ProjectGroupHeading, Rows } from "./rows";
import {
  DropZone,
  useDragController,
  type DragPayload,
  type DropIndicator,
  type DropTargetInfo,
} from "./drag";
import { Collapsible } from "./collapsible";

const isAssigned = (
  item: { pinnedAt: string | null; metadata: Readonly<Record<string, unknown>> },
  sectionId: string,
) => !item.pinnedAt && String(item.metadata[SECTION_METADATA_KEY] ?? "") === sectionId;

const byName = { orderBy: "name" as const };

/** Apply the user's manual session order inside one project group; unknown keys keep name order at the end. */
function applyManualOrder(group: Group<WorkspaceRef>, order: readonly string[] | undefined): Group<WorkspaceRef> {
  if (!order || order.length === 0) return group;
  const rank = (key: string) => {
    const index = order.indexOf(key);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  const items = [...group.items].sort((a, b) => {
    const ra = rank(a.key);
    const rb = rank(b.key);
    if (ra !== rb) return ra - rb;
    return 0;
  });
  return { ...group, items };
}

function sortProjectGroups(groups: readonly Group<WorkspaceRef>[]): Group<WorkspaceRef>[] {
  return [...groups].sort((a, b) => {
    if (a.key === "__noproject") return 1;
    if (b.key === "__noproject") return -1;
    return (a.title ?? a.key).localeCompare(b.title ?? b.key);
  });
}

/**
 * One project inside a section: header, sessions, "+ New workspace". The whole block is a drop
 * zone for sessions (drop on empty space = move into the section); each row stays a finer zone
 * for ordering, and the insertion line follows the pointer live.
 */
function ProjectGroup({
  group,
  view,
  controller,
  order,
  sectionInfo,
  zonePrefix,
}: {
  group: Group<WorkspaceRef>;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
  order: readonly string[];
  sectionInfo: DropTargetInfo;
  zonePrefix: string;
}) {
  const sorted = useMemo(() => applyManualOrder(group, order), [group, order]);
  const areaKey = `${zonePrefix}:area:${group.key}`;
  const info = useMemo<DropTargetInfo>(() => ({ ...sectionInfo }), [sectionInfo]);
  const indicator = useSectionIndicator(controller, [areaKey]);
  const content = (
    <View>
      {group.key === "__noproject" ? (
        <Heading title="No project" view={view} />
      ) : (
        <ProjectGroupHeading projectKey={group.key} title={group.title} view={view} trailing />
      )}
      <Rows items={sorted.items} view={view} controller={controller} ordered />
      {group.key === "__noproject" ? null : (
        <NewWorkspaceRow projectKey={group.key} title={group.title} view={view} />
      )}
    </View>
  );
  return (
    <DropZone
      controller={controller}
      zoneKey={areaKey}
      info={info}
      accepts="workspace"
      priority={2}
      indicator={indicator}
      accent={view.theme.colors.accent}
      tint={view.theme.colors.surface1}
      style={{ borderRadius: 6 }}
    >
      {content}
    </DropZone>
  );
}

/** Indicator state for every zone belonging to one section (header + whole area). */
function useSectionIndicator(
  controller: ReturnType<typeof useDragController>,
  keys: readonly string[],
): DropIndicator {
  const drag = controller.drag;
  const drop = controller.activeDrop;
  if (!drag?.active || !drop || !keys.includes(drop.key)) return "none";
  if (drag.payload.kind === "workspace") return "tint";
  return drop.half === "before" ? "top" : "bottom";
}

/** One divider: caption line plus its workspace groups, grouped by project like the default view.
 *  The whole block (header and content) is a drop zone, so a workspace can be dropped anywhere
 *  inside the section, and another divider can be dropped in to reorder. */
function SectionBlock({
  section,
  index,
  collapsed,
  onToggle,
  view,
  controller,
  order,
}: {
  section: Section;
  index: number;
  collapsed: boolean;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
  order: readonly string[];
}) {
  const counter = useWorkspaces({
    where: (item) => isAssigned(item, section.id),
    groupBy: () => "all",
  });
  const groups = useWorkspaces({
    where: (item) => isAssigned(item, section.id),
    orderBy: "name",
    groupBy: (item) =>
      item.project
        ? [{ key: item.project.key, title: item.projectDisplayName ?? item.project.id }]
        : "__noproject",
  });
  const sorted = useMemo(() => sortProjectGroups(groups), [groups]);
  const count = counter[0]?.items.length ?? 0;
  const headerKey = `header:${section.id}`;
  const areaKey = `area:${section.id}`;
  const indicator = useSectionIndicator(controller, [headerKey, areaKey]);
  const info = useMemo<DropTargetInfo>(
    () => ({ kind: "section", sectionId: section.id, index }),
    [section.id, index],
  );
  const payload = useMemo<DragPayload>(
    () => ({ kind: "section", sectionId: section.id, label: section.title }),
    [section.id, section.title],
  );
  return (
    <DropZone
      controller={controller}
      zoneKey={areaKey}
      info={info}
      accepts="any"
      priority={1}
      indicator={indicator}
      accent={view.theme.colors.accent}
      tint={view.theme.colors.surface1}
      style={{ borderRadius: 6, overflow: "hidden" }}
    >
      <DividerHeader
        title={section.title}
        icon={section.icon}
        collapsed={collapsed}
        count={count}
        onToggle={onToggle}
        view={view}
        controller={controller}
        dragPayload={payload}
        zone={{ key: headerKey, info }}
        indicator={indicator}
      />
      <Collapsible collapsed={collapsed}>
        {sorted.map((group) => (
          <ProjectGroup
            key={group.key}
            group={group}
            view={view}
            controller={controller}
            order={order}
            sectionInfo={info}
            zonePrefix={`section:${section.id}`}
          />
        ))}
      </Collapsible>
    </DropZone>
  );
}

/**
 * Sessions outside every divider. They render at the top of the view with no divider line:
 * grouped by project, each project block a drop zone that clears the session's section.
 */
function UnsectionedBlock({
  sectionIds,
  view,
  controller,
  order,
}: {
  sectionIds: readonly string[];
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
  order: readonly string[];
}) {
  const known = useMemo(() => new Set(sectionIds), [sectionIds]);
  const groups = useWorkspaces({
    where: (item) => !item.pinnedAt && !known.has(String(item.metadata[SECTION_METADATA_KEY] ?? "")),
    orderBy: "name",
    groupBy: (item) =>
      item.project
        ? [{ key: item.project.key, title: item.projectDisplayName ?? item.project.id }]
        : "__noproject",
  });
  const sorted = useMemo(() => sortProjectGroups(groups), [groups]);
  const info = useMemo<DropTargetInfo>(() => ({ kind: "unsorted" }), []);
  if (sorted.length === 0) return null;
  return (
    <View>
      {sorted.map((group) => (
        <ProjectGroup
          key={group.key}
          group={group}
          view={view}
          controller={controller}
          order={order}
          sectionInfo={info}
          zonePrefix="unsectioned"
        />
      ))}
    </View>
  );
}

/** Diagnostic: workspace count for one host via the hook query AND via a direct SDK call. */
function HostCount({ serverId }: { serverId: string }) {
  const items = useWorkspaces({ hosts: [serverId], orderBy: "name" });
  const [direct, setDirect] = useState("…");
  useEffect(() => {
    let alive = true;
    const api = getPaseoClient(serverId);
    Promise.all([
      api.workspaces.list().then((r: { entries?: unknown[] }) => `ws=${r.entries?.length ?? "?"}`),
      api.agents.list().then((r: { entries?: unknown[] }) => `agents=${r.entries?.length ?? "?"}`),
      api.projects.list().then((r: { entries?: unknown[] }) => `projects=${r.entries?.length ?? "?"}`),
    ])
      .then((parts) => {
        if (alive) setDirect(parts.join(" "));
      })
      .catch((error: unknown) => {
        if (alive) setDirect(`err:${error instanceof Error ? error.message.slice(0, 60) : String(error)}`);
      });
    return () => {
      alive = false;
    };
  }, [serverId]);
  return <>{`${serverId.slice(0, 8)}=${items.length}/direct=${direct} `}</>;
}

export function SectionsView(view: PluginSidebarViewProps) {
  const paseo = usePaseo();
  const settings = useSettings(layout);
  const hosts = useHosts();
  const allWorkspaces = useWorkspaces({ orderBy: "name" });
  const perHost = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allWorkspaces) counts.set(item.hostId, (counts.get(item.hostId) ?? 0) + 1);
    return counts;
  }, [allWorkspaces]);
  const explicit = hosts.map((h) => h.serverId);

  const pinned = useWorkspaces({ where: (item) => !!item.pinnedAt, ...byName });

  const assign = useMutation({
    mutationFn: async ({ reference, to }: { reference: WorkspaceRef; to: string | null }) => {
      await paseo.workspaces.ref(reference).setMetadata({ [SECTION_METADATA_KEY]: to });
    },
  });

  const save = useCallback(
    (sections: readonly Section[]): boolean => {
      if (settings.status !== "ready") return false;
      void settings.save({ ...settings.values, sections: [...sections] }, settings.revision);
      return true;
    },
    [settings],
  );

  const reorderSession = useCallback(
    (movedKey: string, beforeKey: string | null, half: "before" | "after", siblings: readonly string[]) => {
      if (settings.status !== "ready") return;
      if (!beforeKey || beforeKey === movedKey) return;
      // Build the group's effective order (manual rank first, then the displayed order),
      // then insert the moved row relative to its target. Persist the group's order.
      const saved = settings.values.order ?? [];
      const rank = (key: string) => {
        const index = saved.indexOf(key);
        return index === -1 ? Number.POSITIVE_INFINITY : index;
      };
      const group = [...siblings].sort((a, b) => {
        const ra = rank(a);
        const rb = rank(b);
        return ra === rb ? 0 : ra - rb;
      });
      const without = group.filter((key) => key !== movedKey);
      let at = without.indexOf(beforeKey);
      if (at === -1) return;
      if (half === "after") at += 1;
      without.splice(at, 0, movedKey);
      const others = saved.filter((key) => !without.includes(key));
      void settings.save({ ...settings.values, order: [...without, ...others] }, settings.revision);
    },
    [settings],
  );

  const controller = useDragController(
    useCallback(
      (payload, target) => {
        if (payload.kind === "workspace") {
          if (target.info.kind === "row") {
            reorderSession(payload.ref.key, target.info.rowKey ?? null, target.half, target.info.siblings ?? []);
            return;
          }
          const to = target.info.kind === "unsorted" ? null : target.info.sectionId ?? null;
          assign.mutate({ reference: payload.ref, to });
          return;
        }
        if (target.info.kind !== "section" || !target.info.sectionId) return;
        if (target.info.sectionId === payload.sectionId) return;
        if (settings.status !== "ready") return;
        const list = [...settings.values.sections];
        const from = list.findIndex((section) => section.id === payload.sectionId);
        if (from < 0) return;
        const [moved] = list.splice(from, 1);
        let to = list.findIndex((section) => section.id === target.info.sectionId);
        if (to < 0) return;
        if (target.half === "after") to += 1;
        list.splice(to, 0, moved);
        save(list);
      },
      [assign, save, settings],
    ),
  );

  const toggleCollapsed = useCallback(
    (key: string) => {
      if (settings.status !== "ready") return;
      const collapsed = settings.values.collapsed.includes(key)
        ? settings.values.collapsed.filter((item) => item !== key)
        : [...settings.values.collapsed, key];
      void settings.save({ ...settings.values, collapsed }, settings.revision);
    },
    [settings],
  );

  const togglePinned = useCallback(() => toggleCollapsed("__pinned"), [toggleCollapsed]);
  const pinnedCollapsed =
    settings.status === "ready" && settings.values.collapsed.includes("__pinned");

  const rootRef = useRef<ComponentRef<typeof View> | null>(null);
  const rootY = useRef(new Animated.Value(0)).current;
  const measureRoot = useCallback(() => {
    rootRef.current?.measureInWindow((_x, y) => rootY.setValue(y));
  }, []);
  useEffect(() => {
    measureRoot();
  }, [measureRoot]);
  const ghostTop = Animated.subtract(controller.pointerY, rootY);

  const style = useMemo(
    () => ({ color: view.theme.colors.foreground, paddingHorizontal: 12, paddingVertical: 4 }),
    [view.theme],
  );

  if (settings.status === "loading") return <Text style={style}>Loading sections…</Text>;
  if (settings.status !== "ready")
    return (
      <View>
        <Text style={style}>{settings.error}</Text>
        <Pressable accessibilityRole="button" onPress={settings.reload}>
          <Heading title="Reload sections" view={view} />
        </Pressable>
        {settings.status === "invalid" ? (
          <Pressable accessibilityRole="button" onPress={settings.reset}>
            <Heading title="Reset sections" view={view} />
          </Pressable>
        ) : null}
      </View>
    );

  const collapsed = new Set(settings.values.collapsed);
  const sections = settings.values.sections;

  return (
    <View style={{ flex: 1 }} ref={rootRef} onLayout={measureRoot}>
      <ScrollView
        onScroll={() => {
          if (controller.drag) controller.remeasure();
        }}
        scrollEventThrottle={100}
      >
        <UnsectionedBlock
          sectionIds={sections.map((section) => section.id)}
          view={view}
          controller={controller}
          order={settings.values.order ?? []}
        />

        {pinned.length ? (
          <View>
            <DividerHeader
              title="Pinned"
              collapsed={pinnedCollapsed}
              count={pinned.length}
              onToggle={togglePinned}
              view={view}
              controller={controller}
              dragPayload={null}
              zone={null}
              indicator="none"
            />
            <Collapsible collapsed={pinnedCollapsed}>
              <Rows items={pinned} view={view} controller={controller} />
            </Collapsible>
          </View>
        ) : null}

        {sections.map((section, index) => (
          <SectionBlock
            key={section.id}
            section={section}
            index={index}
            collapsed={collapsed.has(section.id)}
            onToggle={() => toggleCollapsed(section.id)}
            view={view}
            controller={controller}
            order={settings.values.order ?? []}
          />
        ))}

        {settings.saveError ? <Text style={style}>{settings.saveError}</Text> : null}
        {assign.error ? <Text style={style}>{assign.error.message}</Text> : null}
        <Text
          style={{
            color: view.theme.colors.foregroundMuted,
            fontSize: 10,
            opacity: 0.5,
            paddingHorizontal: 12,
            paddingVertical: 6,
          }}
        >
          workspace-sections {BUILD}
        </Text>
        <Text
          testID="host-diag"
          style={{ color: view.theme.colors.foregroundMuted, fontSize: 10, opacity: 0.6, paddingHorizontal: 12, paddingBottom: 6 }}
        >
          hosts: {hosts.map((h) => `${h.label}(${h.serverId.slice(0, 8)}:${h.status})`).join(", ") || "none"} · ws:{" "}
          {[...perHost.entries()].map(([id, n]) => `${id.slice(0, 8)}=${n}`).join(",") || "0"} · explicit:{" "}
          {explicit.map((id) => (
            <HostCount key={id} serverId={id} />
          ))}
        </Text>
      </ScrollView>
      {controller.drag?.active ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 10,
            right: 10,
            top: ghostTop,
            zIndex: 20,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              backgroundColor: view.theme.colors.surface2,
              borderColor: view.theme.colors.border,
              borderWidth: 1,
              borderRadius: 8,
              paddingVertical: 4,
              paddingHorizontal: 10,
              opacity: 0.95,
            }}
          >
            <Text numberOfLines={1} style={{ color: view.theme.colors.foreground, fontSize: 12 }}>
              {controller.drag.payload.label}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

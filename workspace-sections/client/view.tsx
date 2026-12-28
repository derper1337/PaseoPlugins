import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import {
  usePaseo,
  useSettings,
  useWorkspaces,
  type Group,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { SECTION_METADATA_KEY, UNSORTED_KEY, type Section, layout } from "../shared/layout";
import { DividerHeader, Heading, ProjectGroupHeading, Rows } from "./rows";
import { useDragController, type DragPayload, type DropTargetInfo } from "./drag";
import { Collapsible } from "./collapsible";

const isAssigned = (
  item: { pinnedAt: string | null; metadata: Readonly<Record<string, unknown>> },
  sectionId: string,
) => !item.pinnedAt && String(item.metadata[SECTION_METADATA_KEY] ?? "") === sectionId;

const byName = { orderBy: "name" as const };

function ProjectGroup({
  group,
  view,
  controller,
}: {
  group: Group<WorkspaceRef>;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
}) {
  return (
    <View>
      {group.key === "__noproject" ? (
        <Heading title="No project" view={view} />
      ) : (
        <ProjectGroupHeading projectKey={group.key} title={group.title} view={view} />
      )}
      <Rows items={group.items} view={view} controller={controller} />
    </View>
  );
}

/** One divider: caption line plus its workspace groups, grouped by project like the default view. */
function SectionBlock({
  section,
  index,
  collapsed,
  onToggle,
  view,
  controller,
}: {
  section: Section;
  index: number;
  collapsed: boolean;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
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
  const sorted = useMemo(
    () =>
      [...groups].sort((a, b) => {
        if (a.key === "__noproject") return 1;
        if (b.key === "__noproject") return -1;
        return (a.title ?? a.key).localeCompare(b.title ?? b.key);
      }),
    [groups],
  );
  const count = counter[0]?.items.length ?? 0;
  const zone = useMemo<{ key: string; info: DropTargetInfo }>(
    () => ({ key: `section:${section.id}`, info: { kind: "section", sectionId: section.id, index } }),
    [section.id, index],
  );
  const payload = useMemo<DragPayload>(
    () => ({ kind: "section", sectionId: section.id, label: section.title }),
    [section.id, section.title],
  );
  return (
    <View>
      <DividerHeader
        title={section.title}
        icon={section.icon}
        collapsed={collapsed}
        count={count}
        onToggle={onToggle}
        view={view}
        controller={controller}
        dragPayload={payload}
        zone={zone}
      />
      <Collapsible collapsed={collapsed}>
        {sorted.map((group) => (
          <ProjectGroup key={group.key} group={group} view={view} controller={controller} />
        ))}
      </Collapsible>
    </View>
  );
}

function UnsortedBlock({
  sectionIds,
  collapsed,
  onToggle,
  view,
  controller,
}: {
  sectionIds: readonly string[];
  collapsed: boolean;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
}) {
  const known = useMemo(() => new Set(sectionIds), [sectionIds]);
  const groups = useWorkspaces({
    where: (item) => !item.pinnedAt && !known.has(String(item.metadata[SECTION_METADATA_KEY] ?? "")),
    orderBy: "name",
    groupBy: (item) => {
      const assigned = String(item.metadata[SECTION_METADATA_KEY] ?? "");
      return assigned === "" ? "__nosection" : `lost:${assigned}`;
    },
  });
  const count = groups.reduce((total, group) => total + group.items.length, 0);
  const zone = useMemo<{ key: string; info: DropTargetInfo }>(
    () => ({ key: UNSORTED_KEY, info: { kind: "unsorted" } }),
    [],
  );
  let shownMissingHeading = false;
  return (
    <View>
      <DividerHeader
        title="Unsorted"
        collapsed={collapsed}
        count={count}
        onToggle={onToggle}
        view={view}
        controller={controller}
        dragPayload={null}
        zone={zone}
      />
      <Collapsible collapsed={collapsed}>
        <View>
          {groups.map((group) => {
            const missing = group.key !== "__nosection";
            const heading = missing && !shownMissingHeading ? "Missing section" : null;
            shownMissingHeading = shownMissingHeading || missing;
            return (
              <View key={group.key}>
                {heading ? <Heading title={heading} view={view} /> : null}
                <Rows items={group.items} view={view} controller={controller} />
              </View>
            );
          })}
        </View>
      </Collapsible>
    </View>
  );
}

export function SectionsView(view: PluginSidebarViewProps) {
  const paseo = usePaseo();
  const settings = useSettings(layout);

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

  const controller = useDragController(
    useCallback(
      (payload, target) => {
        if (payload.kind === "workspace") {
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

  const rootRef = useRef<ComponentRef<typeof View> | null>(null);
  const rootY = useRef(new Animated.Value(0)).current;
  const measureRoot = useCallback(() => {
    rootRef.current?.measureInWindow((_x, y) => rootY.setValue(y));
  }, []);
  useEffect(() => {
    measureRoot();
  }, [measureRoot]);
  const ghostTop = Animated.subtract(controller.pointerY, rootY);

  return (
    <View style={{ flex: 1 }} ref={rootRef} onLayout={measureRoot}>
      <ScrollView
        onScroll={() => {
          if (controller.drag) controller.remeasure();
        }}
        scrollEventThrottle={100}
      >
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
          />
        ))}

        <UnsortedBlock
          sectionIds={sections.map((section) => section.id)}
          collapsed={collapsed.has(UNSORTED_KEY)}
          onToggle={() => toggleCollapsed(UNSORTED_KEY)}
          view={view}
          controller={controller}
        />
        {settings.saveError ? <Text style={style}>{settings.saveError}</Text> : null}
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
            <Icon name="GripVertical" size={12} color={view.theme.colors.foregroundMuted} />
            <Text numberOfLines={1} style={{ color: view.theme.colors.foreground, fontSize: 12 }}>
              {controller.drag.payload.label}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

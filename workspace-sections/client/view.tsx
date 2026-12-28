import { useCallback, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  usePaseo,
  useProject,
  useProjects,
  useSettings,
  useWorkspace,
  useWorkspaces,
  type Group,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { SECTION_METADATA_KEY, UNSORTED_KEY, type Section, layout } from "../shared/layout";
import { Heading, ProjectHeading, SectionHeader, WorkspaceRow } from "./rows";

const isAssigned = (item: { pinnedAt: string | null; metadata: Readonly<Record<string, unknown>> }, sectionId: string) =>
  !item.pinnedAt && String(item.metadata[SECTION_METADATA_KEY] ?? "") === sectionId;

/** Project heading resolved from a group key, falling back to plain text. */
function ProjectGroupHeading({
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

function Rows({ items, view, onLongPressRow }: {
  items: readonly WorkspaceRef[];
  view: PluginSidebarViewProps;
  onLongPressRow?: (reference: WorkspaceRef) => void;
}) {
  return (
    <>
      {items.map((reference) => (
        <WorkspaceRow
          key={reference.key}
          reference={reference}
          view={view}
          onLongPress={onLongPressRow ? () => onLongPressRow(reference) : undefined}
        />
      ))}
    </>
  );
}

function ProjectGroup({
  group,
  view,
  onLongPressRow,
}: {
  group: Group<WorkspaceRef>;
  view: PluginSidebarViewProps;
  onLongPressRow: (reference: WorkspaceRef) => void;
}) {
  return (
    <View>
      {group.key === "__noproject" ? (
        <Heading title="No project" view={view} />
      ) : (
        <ProjectGroupHeading projectKey={group.key} title={group.title} view={view} />
      )}
      <Rows items={group.items} view={view} onLongPressRow={onLongPressRow} />
    </View>
  );
}

/** One user-defined divider: header plus its workspace groups, grouped by project. */
function SectionBlock({
  section,
  collapsed,
  onToggle,
  view,
  onLongPressRow,
}: {
  section: Section;
  collapsed: boolean;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  onLongPressRow: (reference: WorkspaceRef) => void;
}) {
  const assigned = useWorkspaces({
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
  const count = assigned[0]?.items.length ?? 0;
  return (
    <View>
      <SectionHeader
        section={section}
        collapsed={collapsed}
        count={count}
        onToggle={onToggle}
        view={view}
      />
      {collapsed
        ? null
        : sorted.map((group) => (
            <ProjectGroup key={group.key} group={group} view={view} onLongPressRow={onLongPressRow} />
          ))}
    </View>
  );
}

/** Workspaces with no section id or an id whose section was deleted. */
function UnsortedBlock({
  sectionIds,
  collapsed,
  onToggle,
  view,
  onLongPressRow,
}: {
  sectionIds: readonly string[];
  collapsed: boolean;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  onLongPressRow: (reference: WorkspaceRef) => void;
}) {
  const known = useMemo(() => new Set(sectionIds), [sectionIds]);
  const groups = useWorkspaces({
    where: (item) =>
      !item.pinnedAt &&
      !known.has(String(item.metadata[SECTION_METADATA_KEY] ?? "")),
    orderBy: "name",
    groupBy: (item) => {
      const assigned = String(item.metadata[SECTION_METADATA_KEY] ?? "");
      return assigned === "" ? "__nosection" : `lost:${assigned}`;
    },
  });
  const count = groups.reduce((total, group) => total + group.items.length, 0);
  let shownMissingHeading = false;
  return (
    <View>
      <SectionHeader
        section={{ title: "Unsorted" }}
        collapsed={collapsed}
        count={count}
        onToggle={onToggle}
        view={view}
      />
      {collapsed
        ? null
        : groups.map((group) => {
            const missing = group.key !== "__nosection";
            const heading = missing && !shownMissingHeading ? "Missing section" : null;
            shownMissingHeading = shownMissingHeading || missing;
            return (
              <View key={group.key}>
                {heading ? <Heading title={heading} view={view} /> : null}
                <Rows items={group.items} view={view} onLongPressRow={onLongPressRow} />
              </View>
            );
          })}
    </View>
  );
}

function MovingBanner({
  reference,
  view,
  sections,
  pending,
  error,
  onPick,
  onCancel,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  sections: readonly Section[];
  pending: boolean;
  error: string | null;
  onPick: (to: string | null) => void;
  onCancel: () => void;
}) {
  const workspace = useWorkspace(reference);
  const style = useMemo(
    () => ({ color: view.theme.colors.foreground, paddingHorizontal: 12, paddingVertical: 4 }),
    [view.theme],
  );
  return (
    <View>
      <Text style={style} numberOfLines={1}>
        Move “{workspace?.title ?? workspace?.name ?? "workspace"}” to:
      </Text>
      {error ? <Text style={style}>{error}</Text> : null}
      {sections.map((section) => (
        <Pressable
          key={section.id}
          accessibilityRole="button"
          accessibilityLabel={`Move to ${section.title}`}
          disabled={pending}
          onPress={() => onPick(section.id)}
        >
          <Heading title={`→ ${section.title}`} view={view} />
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Move to Unsorted"
        disabled={pending}
        onPress={() => onPick(null)}
      >
        <Heading title="→ Unsorted" view={view} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel move" onPress={onCancel}>
        <Heading title="Cancel" view={view} />
      </Pressable>
    </View>
  );
}

export function SectionsView(view: PluginSidebarViewProps) {
  const paseo = usePaseo();
  const settings = useSettings(layout);
  const [moving, setMoving] = useState<WorkspaceRef | null>(null);

  const pinned = useWorkspaces({ where: (item) => !!item.pinnedAt, orderBy: "name" });

  const move = useMutation({
    mutationFn: async ({ to }: { to: string | null }) => {
      if (!moving) return;
      await paseo.workspaces.ref(moving).setMetadata({ [SECTION_METADATA_KEY]: to });
      setMoving(null);
    },
  });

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
  const pinnedCollapsed = settings.status === "ready" && settings.values.collapsed.includes("__pinned");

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
    <ScrollView>
      {moving ? (
        <MovingBanner
          reference={moving}
          view={view}
          sections={sections}
          pending={move.isPending}
          error={move.error?.message ?? null}
          onPick={(to) => move.mutate({ to })}
          onCancel={() => setMoving(null)}
        />
      ) : null}

      {pinned.length ? (
        <View>
          <SectionHeader
            section={{ title: "Pinned" }}
            collapsed={pinnedCollapsed}
            count={pinned.length}
            onToggle={togglePinned}
            view={view}
          />
          {pinnedCollapsed ? null : (
            <Rows
              items={pinned}
              view={view}
              onLongPressRow={(reference) => setMoving(reference)}
            />
          )}
        </View>
      ) : null}

      {sections.map((section) => (
        <SectionBlock
          key={section.id}
          section={section}
          collapsed={collapsed.has(section.id)}
          onToggle={() => toggleCollapsed(section.id)}
          view={view}
          onLongPressRow={(reference) => setMoving(reference)}
        />
      ))}

      <UnsortedBlock
        sectionIds={sections.map((section) => section.id)}
        collapsed={collapsed.has(UNSORTED_KEY)}
        onToggle={() => toggleCollapsed(UNSORTED_KEY)}
        view={view}
        onLongPressRow={(reference) => setMoving(reference)}
      />
      {settings.saveError ? <Text style={style}>{settings.saveError}</Text> : null}
    </ScrollView>
  );
}

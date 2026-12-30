import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import {
  useAgent,
  useAgents,
  usePaseo,
  useSettings,
  useWorkspace,
  useWorkspaces,
  type AgentRef,
  type Group,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { SECTION_METADATA_KEY, type Section, layout } from "../shared/layout";
import { DividerHeader, Heading, ProjectGroupHeading, Rows } from "./rows";
import { ContextMenu } from "./menu";
import { Icon } from "@getpaseo/plugin/client/ui";
import { listenOnNode, onDocumentKey } from "./web";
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

type OpenMenu = (reference: WorkspaceRef, at: { x: number; y: number }) => void;

interface MenuState {
  kind: "workspace";
  workspace: WorkspaceRef;
  x: number;
  y: number;
}

interface SectionMenuState {
  kind: "section";
  sectionId: string;
  x: number;
  y: number;
}

function useMenuFacts(menu: MenuState | null) {
  const workspace = useWorkspace(menu?.workspace ?? "");
  const agents = useAgents({ where: (agent) => agent.workspace.key === (menu?.workspace.key ?? "") });
  const agent = useAgent(agents[0] ?? "");
  const agentRef = agents[0] ?? null;
  return {
    label: workspace?.title ?? workspace?.name ?? menu?.workspace.id ?? "",
    pinned: !!workspace?.pinnedAt,
    running: agent?.status === "running" || agent?.status === "initializing",
    unread: !!agent?.requiresAttention,
    agentRef,
    projectKey: workspace?.project?.key ?? null,
  };
}

/** Apply the user's manual session order inside one project group; unknown keys keep name order at the end. */
type Sorting = "manual" | "name" | "last";
type SortingMap = Readonly<Record<string, Sorting>>;
const SORTINGS: Sorting[] = ["manual", "name", "last"];
const SORT_LABEL: Record<Sorting, string> = { manual: "Вручную", name: "По имени", last: "По дате ответа" };
const SORT_ICON: Record<Sorting, string> = { manual: "GripVertical", name: "ArrowDownAZ", last: "History" };

/** Sort a project group by the chosen mode. "manual" honours drags; the others sort by snapshot fields. */
function applySorting(group: Group<WorkspaceRef>, order: readonly string[] | undefined, sorting: Sorting): Group<WorkspaceRef> {
  if (sorting === "manual") return applyManualOrder(group, order);
  return group;
}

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

function sortProjectGroups(
  groups: readonly Group<WorkspaceRef>[],
  container: string,
  projectOrder: readonly string[] | undefined,
): Group<WorkspaceRef>[] {
  const rank = (key: string) => {
    const index = (projectOrder ?? []).indexOf(`${container}|${key}`);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  return [...groups].sort((a, b) => {
    if (a.key === "__noproject") return 1;
    if (b.key === "__noproject") return -1;
    const ra = rank(a.key);
    const rb = rank(b.key);
    if (ra !== rb) return ra - rb;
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
  sortingMap,
  collapsedProjects,
  sectionInfo,
  zonePrefix,
  openMenu,
  closeMenu,
  openSortMenu,
  onToggleProject,
  projectSiblings,
  container,
  renamingId,
  onRenameEnd,
}: {
  group: Group<WorkspaceRef>;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
  order: readonly string[];
  /** Per-project sorting modes; a project without an entry is manual. */
  sortingMap: SortingMap;
  collapsedProjects: readonly string[];
  sectionInfo: DropTargetInfo;
  zonePrefix: string;
  openMenu: OpenMenu;
  closeMenu: () => void;
  openSortMenu: (projectKey: string) => (at: { x: number; y: number }) => void;
  onToggleProject: (projectKey: string) => void;
  /** Project keys of the same container in display order; used for project reordering. */
  projectSiblings: readonly string[];
  /** "top" or "section:<id>": the container this group lives in. */
  container: string;
  renamingId: string | null;
  onRenameEnd: () => void;
}) {
  const sorting: Sorting = sortingMap[group.key] ?? "manual";
  const sorted = useMemo(() => applySorting(group, order, sorting), [group, order, sorting]);
  const collapsed = collapsedProjects.includes(group.key);
  const areaKey = `${zonePrefix}:area:${group.key}`;
  const projectKey = group.key === "__noproject" ? null : group.key;
  // One zone serves two payload kinds: a session dropped anywhere here moves into the section;
  // a project dropped here reorders relative to this project (before/after by pointer half).
  const [headerHeight, setHeaderHeight] = useState(0);
  const info = useMemo<DropTargetInfo>(
    () => ({ ...sectionInfo, kind: projectKey ? "project" : sectionInfo.kind, projectKey: projectKey ?? undefined, projectSiblings, headerHeight }),
    [sectionInfo, projectKey, projectSiblings, headerHeight],
  );
  const indicatorFor = (kind: "workspace" | "project"): DropIndicator => {
    const drag = controller.drag;
    const drop = controller.activeDrop;
    if (!drag?.active || !drop || drop.key !== areaKey || drag.payload.kind !== kind) return "none";
    if (kind === "workspace") return "tint";
    return drop.half === "before" ? "top" : "bottom";
  };
  const indicator = projectKey ? indicatorFor("project") : useSectionIndicator(controller, [areaKey]);
  const sessionIndicator = useSectionIndicator(controller, [areaKey]);
  const projectPayload = useMemo<DragPayload | null>(
    () => (projectKey ? { kind: "project", projectKey, label: group.title ?? projectKey } : null),
    [projectKey, group.title],
  );
  const content = (
    <View>
      {group.key === "__noproject" ? (
        <Heading title="No project" view={view} />
      ) : (
        <View onLayout={(event) => setHeaderHeight(Math.round(event.nativeEvent.layout.height))}>
          <ProjectGroupHeading
            projectKey={group.key}
            title={group.title}
            view={view}
            sorting={sorting}
            collapsed={collapsed}
            onToggle={() => onToggleProject(group.key)}
            onSort={openSortMenu(group.key)}
            controller={controller}
            dragPayload={projectPayload}
          />
        </View>
      )}
      {/* Sessions stay mounted while collapsed so the height animates instead of snapping. */}
      <Collapsible collapsed={collapsed}>
        <Rows
          items={sorted.items}
          view={view}
          controller={controller}
          ordered={sorting === "manual"}
          sortKey={sorting === "manual" ? null : sorting}
          openMenu={openMenu}
          closeMenu={closeMenu}
          renamingId={renamingId}
          onRenameEnd={onRenameEnd}
        />
      </Collapsible>
    </View>
  );
  return (
    <DropZone
      controller={controller}
      zoneKey={areaKey}
      info={info}
      priority={2}
      accepts="any"
      indicator={projectKey ? indicator : sessionIndicator}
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
  openMenu,
  closeMenu,
  openSectionMenu,
  sortingMap,
  collapsedProjects,
  onToggleProject,
  openSortMenu,
  projectOrder,
  hiddenProjects,
  renamingId,
  onRenameEnd,
}: {
  section: Section;
  index: number;
  collapsed: boolean;
  onToggle: () => void;
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
  order: readonly string[];
  openMenu: OpenMenu;
  closeMenu: () => void;
  openSectionMenu: (sectionId: string) => (at: { x: number; y: number }) => void;
  sortingMap: SortingMap;
  collapsedProjects: readonly string[];
  onToggleProject: (projectKey: string) => void;
  openSortMenu: (projectKey: string) => (at: { x: number; y: number }) => void;
  projectOrder: readonly string[];
  hiddenProjects: readonly string[];
  renamingId: string | null;
  onRenameEnd: () => void;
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
    () => sortProjectGroups(groups.filter((g) => !hiddenProjects.includes(g.key)), `section:${section.id}`, projectOrder),
    [groups, section.id, projectOrder, hiddenProjects],
  );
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
        onContextMenu={openSectionMenu(section.id)}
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
            openMenu={openMenu}
            closeMenu={closeMenu}
            sortingMap={sortingMap}
            collapsedProjects={collapsedProjects}
            onToggleProject={onToggleProject}
            openSortMenu={openSortMenu}
            projectSiblings={sorted.map((g) => g.key)}
            container={`section:${section.id}`}
            renamingId={renamingId}
            onRenameEnd={onRenameEnd}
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
  openMenu,
  closeMenu,
  sortingMap,
  collapsedProjects,
  onToggleProject,
  openSortMenu,
  projectOrder,
  hiddenProjects,
  renamingId,
  onRenameEnd,
}: {
  sectionIds: readonly string[];
  view: PluginSidebarViewProps;
  controller: ReturnType<typeof useDragController>;
  order: readonly string[];
  openMenu: OpenMenu;
  closeMenu: () => void;
  sortingMap: SortingMap;
  collapsedProjects: readonly string[];
  onToggleProject: (projectKey: string) => void;
  openSortMenu: (projectKey: string) => (at: { x: number; y: number }) => void;
  projectOrder: readonly string[];
  hiddenProjects: readonly string[];
  renamingId: string | null;
  onRenameEnd: () => void;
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
  const sorted = useMemo(
    () => sortProjectGroups(groups.filter((g) => !hiddenProjects.includes(g.key)), "top", projectOrder),
    [groups, projectOrder, hiddenProjects],
  );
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
          openMenu={openMenu}
          closeMenu={closeMenu}
          sortingMap={sortingMap}
          collapsedProjects={collapsedProjects}
          onToggleProject={onToggleProject}
          openSortMenu={openSortMenu}
          projectSiblings={sorted.map((g) => g.key)}
          container="top"
          renamingId={renamingId}
          onRenameEnd={onRenameEnd}
        />
      ))}
    </View>
  );
}

/** Live index: project key -> refs of its (non-pinned) workspaces. One row per workspace. */
function ProjectIndex({
  children,
}: {
  children: (index: ReadonlyMap<string, readonly WorkspaceRef[]>) => ReactNode;
}) {
  const [index, setIndex] = useState<Map<string, readonly WorkspaceRef[]>>(new Map());
  const all = useWorkspaces({ where: (item) => !item.pinnedAt });
  const report = useCallback((projectKey: string, reference: WorkspaceRef, present: boolean) => {
    setIndex((prev) => {
      const list = prev.get(projectKey) ?? [];
      const next = present ? (list.some((r) => r.key === reference.key) ? list : [...list, reference]) : list.filter((r) => r.key !== reference.key);
      if (next === list) return prev;
      const map = new Map(prev);
      if (next.length === 0) map.delete(projectKey);
      else map.set(projectKey, next);
      return map;
    });
  }, []);
  return (
    <>
      {all.map((reference) => (
        <ProjectIndexRow key={reference.key} reference={reference} report={report} />
      ))}
      {children(index)}
    </>
  );
}

function ProjectIndexRow({
  reference,
  report,
}: {
  reference: WorkspaceRef;
  report(projectKey: string, reference: WorkspaceRef, present: boolean): void;
}) {
  const workspace = useWorkspace(reference);
  const projectKey = workspace?.project?.key ?? null;
  useEffect(() => {
    if (projectKey) report(projectKey, reference, true);
    return () => {
      if (projectKey) report(projectKey, reference, false);
    };
  }, [projectKey, reference, report]);
  return null;
}

/**
 * Moves a dragged project's sessions on drop. Members are looked up in the live ProjectIndex at
 * drop time through a ref the view keeps, so no snapshot timing is involved.
 */
function ProjectMembers({
  index,
  onDrop,
  register,
}: {
  index: ReadonlyMap<string, readonly WorkspaceRef[]>;
  onDrop(payload: { kind: "project"; projectKey: string }, target: { info: DropTargetInfo; half: "before" | "after" }): void;
  register(fn: ((payload: { kind: "project"; projectKey: string }, target: { info: DropTargetInfo; half: "before" | "after" }) => void) | null): void;
}) {
  const paseo = usePaseo();
  const indexRef = useRef(index);
  indexRef.current = index;
  useEffect(() => {
    register((payload, target) => {
      const sectionId = target.info.sectionId ?? null;
      for (const reference of indexRef.current.get(payload.projectKey) ?? []) {
        void paseo.workspaces.ref(reference).setMetadata({ [SECTION_METADATA_KEY]: sectionId });
      }
      onDrop(payload, target);
    });
    return () => register(null);
  }, [onDrop, register, paseo]);
  return null;
}

/** Resolves each sectioned workspace's project and folds them into project -> ordered section ids. */
function SectionProjectMap({
  references,
  sectionOrder,
  children,
}: {
  references: readonly WorkspaceRef[];
  sectionOrder: readonly string[];
  children: (knownSections: ReadonlyMap<string, string[]>) => ReactNode;
}) {
  const [map, setMap] = useState<ReadonlyMap<string, string[]>>(new Map());
  return (
    <>
      {references.map((reference) => (
        <SectionProjectRow
          key={reference.key}
          reference={reference}
          sectionOrder={sectionOrder}
          report={(projectKey, sectionId) => {
            setMap((prev) => {
              const list = prev.get(projectKey) ?? [];
              if (list.includes(sectionId)) return prev;
              const next = new Map(prev);
              next.set(projectKey, [...list, sectionId].sort((a, b) => sectionOrder.indexOf(a) - sectionOrder.indexOf(b)));
              return next;
            });
          }}
        />
      ))}
      {children(map)}
    </>
  );
}

function SectionProjectRow({
  reference,
  report,
}: {
  reference: WorkspaceRef;
  sectionOrder: readonly string[];
  report(projectKey: string, sectionId: string): void;
}) {
  const workspace = useWorkspace(reference);
  const sectionId = String(workspace?.metadata[SECTION_METADATA_KEY] ?? "");
  const projectKey = workspace?.project?.key ?? null;
  useEffect(() => {
    if (workspace && projectKey && sectionId) report(projectKey, sectionId);
  }, [workspace, projectKey, sectionId, report]);
  return null;
}

/**
 * Moves freshly created sessions under a divider when their project already lives in one.
 * Runs once per workspace: a decision is final for the app session so a user who drags a session
 * back out is never fought by the plugin.
 */
function AutoFiler({
  sectionIds,
  knownSections,
}: {
  /** Section ids in display order; the first one containing the project wins. */
  sectionIds: readonly string[];
  /** project key -> ordered section ids that already contain this project. */
  knownSections: ReadonlyMap<string, string[]>;
}) {
  const paseo = usePaseo();
  const decided = useRef<Set<string>>(new Set());
  const unsectioned = useWorkspaces({
    where: (item) => !item.pinnedAt && !sectionIds.includes(String(item.metadata[SECTION_METADATA_KEY] ?? "")),
  });
  // Resolve each candidate's project through a per-ref hook; refs are cheap and stable.
  return (
    <>
      {unsectioned.map((reference) => (
        <AutoFileRow
          key={reference.key}
          reference={reference}
          knownSections={knownSections}
          decide={(projectKey) => {
            if (decided.current.has(reference.key)) return;
            decided.current.add(reference.key);
            const targets = knownSections.get(projectKey);
            if (!targets || targets.length === 0) return;
            void paseo.workspaces.ref(reference).setMetadata({ [SECTION_METADATA_KEY]: targets[0] });
          }}
        />
      ))}
    </>
  );
}

function AutoFileRow({
  reference,
  knownSections,
  decide,
}: {
  reference: WorkspaceRef;
  knownSections: ReadonlyMap<string, string[]>;
  decide(projectKey: string): void;
}) {
  const workspace = useWorkspace(reference);
  useEffect(() => {
    if (!workspace) return;
    if (workspace.metadata[SECTION_METADATA_KEY] !== undefined) return;
    // A workspace created via "+" can briefly exist before its project is attached. Do not
    // decide yet: wait until the project is known, otherwise the session is filed as "outside".
    if (!workspace.project) return;
    decide(workspace.project.key);
  }, [workspace, decide, reference.key]);
  return null;
}

/** Builds the view with access to client capabilities the props do not carry. */
export function createSectionsView(openSettings: (id: string) => void) {
  return function SectionsView(view: PluginSidebarViewProps) {
  const paseo = usePaseo();
  const settings = useSettings(layout);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [sectionMenu, setSectionMenu] = useState<SectionMenuState | null>(null);
  const [sortMenu, setSortMenu] = useState<{ projectKey: string; x: number; y: number } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const facts = useMenuFacts(menu);
  const openMenu: OpenMenu = useCallback((reference, at) => {
    setSectionMenu(null);
    setMenu({ kind: "workspace", workspace: reference, x: at.x, y: at.y });
  }, []);
  const openSectionMenu = useCallback((sectionId: string) => (at: { x: number; y: number }) => {
    setMenu(null);
    setSortMenu(null);
    setSectionMenu({ kind: "section", sectionId, x: at.x, y: at.y });
  }, []);
  const openSortMenu = useCallback((projectKey: string) => (at: { x: number; y: number }) => {
    setMenu(null);
    setSectionMenu(null);
    setSortMenu({ projectKey, x: at.x, y: at.y });
  }, []);
  const onRenameEnd = useCallback(() => setRenamingId(null), []);
  const closeMenu = useCallback(() => {
    setMenu((current) => (current ? null : current));
    setSectionMenu((current) => (current ? null : current));
    setSortMenu((current) => (current ? null : current));
  }, []);
  useEffect(() => {
    if (!menu && !sectionMenu && !sortMenu) return;
    const listener = onDocumentKey("Escape", closeMenu);
    return () => listener.remove();
  }, [menu, sectionMenu, sortMenu, closeMenu]);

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

  // A project moves as a unit: every session of that project gets the target section, and the
  // project's rank in its destination container is set relative to the target project.
  const projectOrder: readonly string[] = settings.status === "ready" ? settings.values.projectOrder ?? [] : [];
  const hiddenProjects: readonly string[] = settings.status === "ready" ? settings.values.hiddenProjects ?? [] : [];
  // Stable identity: ProjectMembers registers through it in an effect, and a fresh inline closure
  // every render would make that effect unregister the handler right when a drag re-renders.
  const registerProjectDrop = useCallback(
    (fn: ((payload: { kind: "project"; projectKey: string }, target: { info: DropTargetInfo; half: "before" | "after" }) => void) | null) => {
      handleProjectDropRef.current = fn;
    },
    [],
  );
  const handleProjectDropRef = useRef<((payload: { kind: "project"; projectKey: string }, target: { info: DropTargetInfo; half: "before" | "after" }) => void) | null>(null);
  // Ordering part of a project drop (the move is done by <ProjectMembers>). The stored order
  // is the FULL order of the destination container: projects missing from it sort last, so a
  // partial list would lift every listed project above the unlisted ones.
  const orderProjectDrop = useCallback(
    (payload: { kind: "project"; projectKey: string }, target: { info: DropTargetInfo; half: "before" | "after" }) => {
      if (settings.status !== "ready") return;
      const targetKey = target.info.projectKey ?? null;
      if (!targetKey || targetKey === payload.projectKey) return;
      const sectionId = target.info.sectionId ?? null;
      const prefix = `${sectionId ? `section:${sectionId}` : "top"}|`;
      const siblings = target.info.projectSiblings ?? [];
      // Effective order of the container = stored rank first, then display order.
      const stored = projectOrder.filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
      const effective = [...siblings].sort((a, b) => {
        const ia = stored.indexOf(a);
        const ib = stored.indexOf(b);
        return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib);
      });
      const without = effective.filter((key) => key !== payload.projectKey);
      const at = without.indexOf(targetKey);
      if (at === -1) return;
      without.splice(at + (target.half === "after" ? 1 : 0), 0, payload.projectKey);
      const others = projectOrder.filter((key) => !key.startsWith(prefix));
      void settings.save(
        { ...settings.values, projectOrder: [...others, ...without.map((key) => prefix + key)] },
        settings.revision,
      );
    },
    [settings, projectOrder],
  );
  const controller = useDragController(
    useCallback(
      (payload, target) => {
        if (payload.kind === "project") {
          handleProjectDropRef.current?.(payload, target);
          return;
        }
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

  // Project -> ordered section ids that already contain that project (used by AutoFiler).
  const sectionedRefs = useWorkspaces({
    where: (item) => !item.pinnedAt && !!item.project && (settings.status === "ready" ? settings.values.sections : []).some((section) => section.id === String(item.metadata[SECTION_METADATA_KEY] ?? "")),
  });
  const togglePinned = useCallback(() => toggleCollapsed("__pinned"), [toggleCollapsed]);
  const toggleProject = useCallback(
    (projectKey: string) => {
      if (settings.status !== "ready") return;
      const current = settings.values.collapsedProjects ?? [];
      const next = current.includes(projectKey)
        ? current.filter((key) => key !== projectKey)
        : [...current, projectKey];
      void settings.save({ ...settings.values, collapsedProjects: next }, settings.revision);
    },
    [settings],
  );
  const setProjectSorting = useCallback(
    (projectKey: string, sorting: Sorting) => {
      if (settings.status !== "ready") return;
      const current = settings.values.sorting ?? {};
      if (current[projectKey] === sorting) return;
      const next = { ...current };
      if (sorting === "manual") delete next[projectKey];
      else next[projectKey] = sorting;
      void settings.save({ ...settings.values, sorting: next }, settings.revision);
    },
    [settings],
  );
  const pinnedCollapsed =
    settings.status === "ready" && settings.values.collapsed.includes("__pinned");

  const rootRef = useRef<ComponentRef<typeof View> | null>(null);
  const listRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  // Close the anchored menu on any scroll of the list (wheel, trackpad, keyboard): the row it
  // belongs to moves away, and a menu left floating where it was opened is misleading.
  useEffect(() => {
    if ((!menu && !sectionMenu && !sortMenu) || !listRef.current) return;
    return listenOnNode(listRef.current, "scroll", closeMenu).remove;
  }, [menu, sectionMenu, sortMenu, closeMenu]);
  const rootY = useRef(new Animated.Value(0)).current;
  const [rootBox, setRootBox] = useState({ x: 0, y: 0, w: 360, h: 600 });
  const measureRoot = useCallback(() => {
    rootRef.current?.measureInWindow((x, y, w, h) => {
      rootY.setValue(y);
      setRootBox((prev) => (prev.x === x && prev.y === y && prev.w === w && prev.h === h ? prev : { x, y, w, h }));
    });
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
  const sortingMap: SortingMap = settings.values.sorting ?? {};
  const collapsedProjects = settings.values.collapsedProjects ?? [];

  return (
    <View style={{ flex: 1 }} ref={rootRef} onLayout={measureRoot}>
      <ScrollView
        ref={listRef}
        onScroll={() => {
          if (controller.drag) controller.remeasure();
          closeMenu();
        }}
        scrollEventThrottle={100}
      >
        <ProjectIndex>
          {(projectIndex) => (
            <ProjectMembers index={projectIndex} onDrop={orderProjectDrop} register={registerProjectDrop} />
          )}
        </ProjectIndex>
        <SectionProjectMap references={sectionedRefs} sectionOrder={sections.map((section) => section.id)}>
          {(knownSections) => (
            <AutoFiler sectionIds={sections.map((section) => section.id)} knownSections={knownSections} />
          )}
        </SectionProjectMap>
        <UnsectionedBlock
          sectionIds={sections.map((section) => section.id)}
          view={view}
          controller={controller}
          order={settings.values.order ?? []}
          openMenu={openMenu}
          closeMenu={closeMenu}
          sortingMap={sortingMap}
          collapsedProjects={collapsedProjects}
          onToggleProject={toggleProject}
          openSortMenu={openSortMenu}
          projectOrder={projectOrder}
          hiddenProjects={hiddenProjects}
          renamingId={renamingId}
          onRenameEnd={onRenameEnd}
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
              <Rows
                items={pinned}
                view={view}
                controller={controller}
                openMenu={openMenu}
                closeMenu={closeMenu}
                renamingId={renamingId}
                onRenameEnd={onRenameEnd}
              />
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
            openMenu={openMenu}
            closeMenu={closeMenu}
            openSectionMenu={openSectionMenu}
            sortingMap={sortingMap}
            collapsedProjects={collapsedProjects}
            onToggleProject={toggleProject}
            openSortMenu={openSortMenu}
            projectOrder={projectOrder}
            hiddenProjects={hiddenProjects}
            renamingId={renamingId}
            onRenameEnd={onRenameEnd}
          />
        ))}

        {settings.saveError ? <Text style={style}>{settings.saveError}</Text> : null}
        {assign.error ? <Text style={style}>{assign.error.message}</Text> : null}
        {menuNotice ? (
          <Text style={{ color: view.theme.colors.statusDanger, fontSize: 11, paddingHorizontal: 12, paddingVertical: 4 }}>
            {menuNotice}
          </Text>
        ) : null}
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
      {sortMenu && settings.status === "ready" ? (
        <ContextMenu
          x={sortMenu.x - rootBox.x}
          y={sortMenu.y - rootBox.y}
          viewportWidth={rootBox.w}
          viewportHeight={rootBox.h}
          theme={view.theme}
          onClose={closeMenu}
          entries={SORTINGS.map((id) => ({
            id,
            label: `${(settings.values.sorting ?? {})[sortMenu.projectKey] === id ? "✓ " : ""}${SORT_LABEL[id]}`,
            onSelect: () => setProjectSorting(sortMenu.projectKey, id),
          }))}
        />
      ) : null}
      {sectionMenu && settings.status === "ready" ? (
        <ContextMenu
          x={sectionMenu.x - rootBox.x}
          y={sectionMenu.y - rootBox.y}
          viewportWidth={rootBox.w}
          viewportHeight={rootBox.h}
          theme={view.theme}
          onClose={closeMenu}
          entries={[
            {
              id: "toggle",
              label: collapsed.has(sectionMenu.sectionId) ? "Развернуть" : "Свернуть",
              onSelect: () => toggleCollapsed(sectionMenu.sectionId),
            },
            {
              id: "rename",
              label: "Переименовать…",
              onSelect: () => openSettings("manage"),
            },
            {
              id: "remove",
              label: "Убрать разделитель",
              danger: true,
              onSelect: () => {
                // Sessions stay; without a divider they return to the top of the view.
                save(settings.values.sections.filter((section) => section.id !== sectionMenu.sectionId));
                toggleCollapsed(sectionMenu.sectionId);
              },
            },
          ]}
        />
      ) : null}
      {menu ? (
        <ContextMenu
          x={menu.x - rootBox.x}
          y={menu.y - rootBox.y}
          viewportWidth={rootBox.w}
          viewportHeight={rootBox.h}
          theme={view.theme}
          onClose={() => setMenu(null)}
          entries={[
            {
              id: "rename",
              label: "Переименовать",
              onSelect: () => setRenamingId(menu.workspace.key),
            },
            {
              id: "pin",
              label: facts.pinned ? "Открепить" : "Закрепить",
              onSelect: () => {
                void paseo.workspaces
                  .ref(menu.workspace)
                  .setPinned(!facts.pinned)
                  .catch((error: unknown) => setMenuNotice(error instanceof Error ? error.message : String(error)));
              },
            },
            {
              id: "read",
              label: "Отметить как прочитанное",
              disabled: !facts.unread,
              onSelect: () => {
                if (!facts.agentRef) return;
                void paseo.agents
                  .ref(facts.agentRef)
                  .clearAttention()
                  .catch((error: unknown) => setMenuNotice(error instanceof Error ? error.message : String(error)));
              },
            },
            {
              id: "stop",
              label: "Остановить",
              disabled: !facts.running,
              onSelect: () => {
                if (!facts.agentRef) return;
                void paseo.agents
                  .ref(facts.agentRef)
                  .cancel()
                  .catch((error: unknown) => setMenuNotice(error instanceof Error ? error.message : String(error)));
              },
            },
            {
              id: "hide",
              label: "Скрыть проект",
              // Also disabled once hidden: a pinned session of a hidden project stays in the Pinned block.
              disabled: !facts.projectKey || hiddenProjects.includes(facts.projectKey),
              onSelect: () => {
                if (!facts.projectKey || settings.status !== "ready") return;
                void settings.save(
                  { ...settings.values, hiddenProjects: [...new Set([...hiddenProjects, facts.projectKey])] },
                  settings.revision,
                );
              },
            },
            {
              id: "archive",
              label: "Архивировать",
              danger: true,
              disabled: facts.running,
              onSelect: () => {
                void paseo.workspaces
                  .ref(menu.workspace)
                  .archive()
                  .then((result: { archivedAt: string | null; error?: string | null }) => {
                    if (result.archivedAt == null) setMenuNotice(result.error ?? "Архивация заблокирована");
                  })
                  .catch((error: unknown) => setMenuNotice(error instanceof Error ? error.message : String(error)));
              },
            },
          ]}
        />
      ) : null}
    </View>
  );
  };
}

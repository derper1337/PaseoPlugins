// Mock of "@getpaseo/plugin/client" for the browser harness.
// Fixtures mirror the real daemon data (16 workspaces, one agent each, projects).
import { useSyncExternalStore } from "react";
import { runQuery } from "./query";

export type LogEntry = string;

const listeners = new Set<() => void>();
// Immutable snapshot per state change (what the real hooks deliver); subscribers re-render on a new reference.
let snapshotCache: Store | null = null;
function emit() {
  snapshotCache = null;
  for (const listener of listeners) listener();
}

const hostId = "local";
const ref = (kind: string, id: string) => ({ kind, hostId, id, key: `${kind}:${id}` });

export const sectionsFixture = [
  { id: "s1", title: "[WARNING] Windows", icon: "TriangleAlert" },
  { id: "s2", title: "WSL virtual space" },
];

type WsStatus = "running" | "attention" | "done";

const workspaceSeeds = [
  { id: "wks_aef71e41c45bd497", name: "Структура запроса", project: "admin", indicator: "done", section: "s2" },
  { id: "wks_9659c4a48255a3e8", name: "Ask a multiple-choice question", project: "admin", indicator: "attention", section: "s2" },
  { id: "wks_b0cdb6b80d7fa628", name: "Разбираюсь с пасей. . .", project: "admin", indicator: "done", section: null },
  { id: "wks_7c7f2adbacda03a4", name: "Разборки с закрытием сессии", project: "admin", indicator: "done", section: null },
  { id: "wks_fd7e45f43f486a6c", name: "Break down request tokens by tools", project: "admin", indicator: "done", section: "s1" },
  { id: "wks_8dc417a72fffe727", name: "Design agent process for pi + pasea UI", project: "admin", indicator: "done", section: null },
  { id: "wks_fe378dca690ced20", name: "Add collapsible workspace sidebar dividers", project: "PaseoPlugins", indicator: "running", section: null },
  { id: "wks_7a7516914f231c5a", name: "fs-tree-sidebar", project: "PaseoPlugins", indicator: "done", section: null, pinned: true },
  { id: "wks_10c473ebbc3b2386", name: "Adjust cogmindTheme colors", project: "CogmindTheme", indicator: "done", section: null },
  { id: "wks_demo_error", name: "Add collapsible workspace sidebar dividers (demo)", project: "PaseoPlugins", indicator: "done", section: null },
  { id: "wks_13eaf1312a1f55bf", name: "Create simple Node.js file in project", project: "agent-loop-tryOut", indicator: "done", section: null },
];

const projectNames: Record<string, string> = {
  admin: "admin",
  PaseoPlugins: "PaseoPlugins",
  CogmindTheme: "CogmindTheme",
  "agent-loop-tryOut": "agent-loop-tryOut",
};

export interface Store {
  sections: { id: string; title: string; icon?: string }[];
  collapsed: string[];
  order: string[];
  collapsedProjects: string[];
  sorting: Record<string, "manual" | "name" | "last">;
  projectOrder: string[];
  hiddenProjects: string[];
  workspaces: any[];
  agents: any[];
  log: LogEntry[];
}

const store: Store = {
  sections: sectionsFixture.map((s) => ({ ...s })),
  collapsed: [],
  order: [],
  collapsedProjects: [],
  sorting: {},
  projectOrder: [],
  hiddenProjects: [],
  workspaces: workspaceSeeds.map((seed) => ({
    ref: ref("workspace", seed.id),
    hostId,
    id: seed.id,
    name: seed.name,
    title: null,
    indicator: seed.indicator as WsStatus,
    indicatorLabel: seed.indicator,
    pinnedAt: "pinned" in seed ? "2026-12-28T10:00:00Z" : null,
    project: seed.project ? ref("project", seed.project) : null,
    projectDisplayName: seed.project ? projectNames[seed.project] : null,
    projectKey: seed.project ?? null,
    metadata: seed.section ? { workspaceSection: seed.section } : {},
    status: seed.indicator,
    lastPromptAt: new Date(Date.now() - seed.name.length * 3_600_000).toISOString(),
    createdAt: new Date(Date.now() - seed.name.length * 7_200_000).toISOString(),
  })),
  agents: workspaceSeeds.map((seed, index) => ({
    ref: ref("agent", `agt_${seed.id}`),
    hostId,
    id: `agt_${seed.id}`,
    workspace: ref("workspace", seed.id),
    provider: "pi/zai-corp/glm-5.3-flash",
    title: null,
    status: index % 4 === 0 ? "running" : index % 4 === 1 ? "idle" : "closed",
    requiresAttention: index % 4 === 1 || index % 4 === 2,
    attentionReason: index % 4 === 1 ? "finished" : index % 4 === 2 ? "error" : null,
    lastActivityAt: new Date(Date.now() - index * 60_000).toISOString(),
    backgroundWork: { count: 0 },
  })),
  log: [],
};

/** Demo control: set the demo agent's state to show each marker. */
export function __setDemo(state: "running" | "finished" | "problem" | "read-problem" | "read") {
  const agent = store.agents.find((a) => a.id === "agt_wks_demo_error");
  if (!agent) return;
  agent.status = state === "running" ? "running" : "idle";
  agent.requiresAttention = state === "finished" || state === "problem";
  agent.attentionReason = state === "finished" ? "finished" : state === "problem" || state === "read-problem" ? "error" : null;
  emit();
}

/** Simulates the "+" flow: a workspace row that exists before its agent does. */
export function __addBareWorkspace() {
  const ref = { kind: "workspace", hostId: "local", id: `wks_bare_${Date.now()}`, key: `workspace:wks_bare_${Date.now()}` };
  store.workspaces = [...store.workspaces, { ref, hostId: "local", id: ref.id, name: "", title: null, indicator: "done", indicatorLabel: "", pinnedAt: null, project: null, projectDisplayName: null, projectKey: null, metadata: {}, status: "done" }];
  emit();
  return ref.id;
}

export function __getStore() {
  return store;
}
if (typeof globalThis !== "undefined") {
  (globalThis as any).__wsStore = store;
}
export function __subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function buildSnapshot(): Store {
  return {
    sections: store.sections.map((s) => ({ ...s })),
    collapsed: [...store.collapsed],
    order: [...store.order],
    collapsedProjects: [...store.collapsedProjects],
    sorting: store.sorting,
    projectOrder: [...store.projectOrder],
    hiddenProjects: [...store.hiddenProjects],
    workspaces: [...store.workspaces],
    agents: [...store.agents],
    log: [...store.log],
  };
}
function getSnapshot(): Store {
  if (snapshotCache == null) snapshotCache = buildSnapshot();
  return snapshotCache;
}
export function __log(entry: LogEntry) {
  store.log = [entry, ...store.log].slice(0, 8);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(_definition: unknown) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    status: "ready" as const,
    values: { sections: snapshot.sections, collapsed: snapshot.collapsed, order: snapshot.order, collapsedProjects: snapshot.collapsedProjects, sorting: snapshot.sorting, projectOrder: snapshot.projectOrder, hiddenProjects: snapshot.hiddenProjects },
    revision: "r1",
    saving: false,
    saveError: null,
    save: async (values: any) => {
      store.sections = values.sections;
      store.collapsed = values.collapsed;
      store.order = values.order ?? [];
      store.collapsedProjects = values.collapsedProjects ?? [];
      store.sorting = values.sorting ?? {};
      store.projectOrder = values.projectOrder ?? [];
      store.hiddenProjects = values.hiddenProjects ?? [];
      __log(`settings saved: ${values.sections.length} sections, collapsed ${values.collapsed.length}`);
      emit();
      return true;
    },
    reset: async () => true,
    reload: async () => {},
  };
}

export function usePaseo() {
  return {
    agents: {
      ref: (agent: any) => ({
        clearAttention: async () => {
          const a = store.agents.find((x) => x.ref.key === (typeof agent === "string" ? agent : agent.key));
          if (a) { a.requiresAttention = false; __log(`clearAttention ${a.id.slice(0, 14)}`); emit(); }
        },
        cancel: async () => {
          const a = store.agents.find((x) => x.ref.key === (typeof agent === "string" ? agent : agent.key));
          if (a) { a.status = "idle"; __log(`cancel ${a.id.slice(0, 14)}`); emit(); }
        },
      }),
    },
    workspaces: {
      ref: (workspace: any) => ({
        archive: async () => {
          const key = typeof workspace === "string" ? workspace : workspace.key;
          const item = store.workspaces.find((candidate) => candidate.ref.key === key);
          if (!item) throw new Error(`unknown workspace ${key}`);
          if (item.name.startsWith("fs-tree")) return { archivedAt: null, error: "Blocked by test warning" };
          store.workspaces = store.workspaces.filter((w) => w !== item);
          store.agents = store.agents.filter((a) => a.workspace.key !== key);
          __log(`archived ${item.name}`);
          emit();
          return { archivedAt: new Date().toISOString() };
        },
        setTitle: async (title: string) => {
          const item = store.workspaces.find((w) => w.ref.key === (typeof workspace === "string" ? workspace : workspace.key));
          if (item) { item.title = title; __log(`renamed → ${title}`); emit(); }
          return { title };
        },
        setPinned: async (pinned: boolean) => {
          const item = store.workspaces.find((w) => w.ref.key === (typeof workspace === "string" ? workspace : workspace.key));
          if (item) { item.pinnedAt = pinned ? new Date().toISOString() : null; __log(`pinned=${pinned}`); emit(); }
        },
        setMetadata: async (patch: Record<string, unknown>) => {
          const key = typeof workspace === "string" ? workspace : workspace.key;
          const item = store.workspaces.find((candidate) => candidate.ref.key === key);
          if (!item) throw new Error(`unknown workspace ${key}`);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null) delete item.metadata[k];
            else item.metadata[k] = v;
          }
          __log(`metadata ${item.name} → ${JSON.stringify(patch)}`);
          emit();
        },
      }),
    },
  };
}

export function useWorkspaces(query?: any) {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot), runQuery(store.workspaces, query);
}

export function useAgents(query?: any) {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot), runQuery(store.agents, query);
}

const cache = new Map<string, any>();
function cached<T>(ref: any, extract: () => T): T {
  const key = ref?.key ?? String(ref);
  if (!cache.has(`v:${key}`)) cache.set(`v:${key}`, extract());
  return cache.get(`v:${key}`);
}

export function useWorkspace(reference: any) {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const key = typeof reference === "string" ? reference : reference?.key;
  return cached(reference, () => store.workspaces.find((w) => w.ref.key === key) ?? null);
}

export function useAgent(reference: any) {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const key = typeof reference === "string" ? reference : reference?.key;
  return cached(reference, () => store.agents.find((a) => a.ref.key === key) ?? null);
}

export function useHosts() {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return [{ serverId: "local", label: "local (harness)", status: "online" }];
}

export function useProjects(_query?: any) {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return Object.keys(projectNames).map((id) => ref("project", id));
}

export function useProject(reference: any) {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const key = typeof reference === "string" ? reference : reference?.key;
  return cached(reference, () => ({ ref: reference, displayName: projectNames[key.split(":")[1]] ?? key }));
}

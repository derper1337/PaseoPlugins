import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  useRpc,
  useWorkspace,
  useWorkspaceLayout,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import type { PluginSidebarViewController } from "@getpaseo/plugin/client";
import {
  createEntryRpc,
  deleteEntryRpc,
  fsRootsRpc,
  listDirRpc,
  renameEntryRpc,
  type FsEntry,
} from "../shared/rpc";
import { loadSavedHideHidden, loadSavedRoot, saveHideHidden, saveRoot } from "./persist";
import { createViewSwitchChips } from "./switch-chips";
import { ContextMenu, type MenuTarget } from "./context-menu";
import {
  attachContextMenu,
  measureContainer,
  type ContainerMetrics,
  type ContextPosition,
} from "./web";

type Listing =
  | { status: "loading" }
  | { status: "ready"; entries: FsEntry[]; truncated: boolean; error: string | null };

interface QuickRoot {
  key: string;
  label: string;
  path: string;
  icon: string;
}

interface TreeRow {
  key: string;
  path: string;
  name: string;
  kind: "root" | "directory" | "file" | "note";
  note?: string;
  depth: number;
  expanded: boolean;
  loading: boolean;
  truncated: boolean;
  error: string | null;
}

const DEFAULT_ROOT = "~";
const ROW_HEIGHT = 24;

/** Dot-entries are the Unix notion of hidden files; filtering happens at render time only. */
function isVisibleEntry(name: string, hideHidden: boolean): boolean {
  return !hideHidden || !name.startsWith(".");
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

/** `~/…` when the path lives under the host home, otherwise the absolute path. */
function displayPath(absolute: string, home: string | null): string {
  if (!home) return absolute;
  if (absolute === home) return "~";
  if (absolute.startsWith(`${home}/`)) return `~${absolute.slice(home.length)}`;
  return absolute;
}

function parentOf(absolute: string): string | null {
  if (!absolute || absolute === "/") return null;
  const trimmed = absolute.replace(/\/+$/, "");
  const cut = trimmed.lastIndexOf("/");
  if (cut <= 0) return "/";
  return trimmed.slice(0, cut);
}

function fileIconName(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  const ext = dot > 0 ? lower.slice(dot + 1) : "";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "avif"].includes(ext)) {
    return "FileImage";
  }
  if (["zip", "gz", "tgz", "tar", "bz2", "xz", "7z", "rar"].includes(ext)) return "FileArchive";
  if (["json", "jsonc", "yaml", "yml", "toml", "ini", "conf", "lock"].includes(ext)) {
    return "FileJson";
  }
  if (
    [
      "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "go", "rs", "java", "c", "h", "cpp", "hpp",
      "cs", "rb", "php", "swift", "kt", "sh", "bash", "zsh", "fish", "sql", "css", "scss", "html",
    ].includes(ext)
  ) {
    return "FileCode";
  }
  if (["md", "mdx", "txt", "log", "rst", "adoc"].includes(ext) || ext === "") return "FileText";
  return "File";
}

/**
 * The sidebar's Files view: a lazily expanded tree over the whole host file system with a
 * freely selectable root. Files open in the active workspace's editor (Paseo's own `paseo/file`
 * panel accepts absolute and `~/…` paths, so files outside the workspace open fine).
 */
export function createFilesView(sidebarView: PluginSidebarViewController) {
  // Only compact layouts (phones) render the chips inside the view: on desktop the chips live in
  // the sidebar's nav area, above the view slot, where every view shows them.
  const SwitchChips = createViewSwitchChips(sidebarView);

  function FilesView(view: PluginSidebarViewProps) {
    const { theme } = view;
    const toast = useToast();
    const list = useRpc(listDirRpc);
    const createEntry = useRpc(createEntryRpc);
    const deleteEntry = useRpc(deleteEntryRpc);
    const renameEntry = useRpc(renameEntryRpc);

    const [root, setRoot] = useState<string>(() => loadSavedRoot() ?? DEFAULT_ROOT);
    const [hideHidden, setHideHidden] = useState<boolean>(() => loadSavedHideHidden() ?? false);
    const [rootResolved, setRootResolved] = useState<string | null>(null);
    const [rootListing, setRootListing] = useState<Listing>({ status: "loading" });
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
    const [listings, setListings] = useState<ReadonlyMap<string, Listing>>(new Map());
    const [rootsOpen, setRootsOpen] = useState(false);
    const [pathDraft, setPathDraft] = useState("");
    const [info, setInfo] = useState<{ home: string; projects: string | null } | null>(null);
    /** Bumped to re-run the root listing after a mutation touched the tree. */
    const [rootTick, setRootTick] = useState(0);
    const [menu, setMenu] = useState<{
      target: MenuTarget;
      parent: string;
      placement: ContextPosition | null;
      container: ContainerMetrics | null;
    } | null>(null);
    const containerRef = useRef<View | null>(null);

    const pending = useRef(new Set<string>());

    const rootsRequest = useRpc(fsRootsRpc);
    useEffect(() => {
      let cancelled = false;
      rootsRequest({})
        .then((res) => {
          if (!cancelled) setInfo({ home: res.home, projects: res.projects });
        })
        .catch(() => {
          // Quick roots stay hidden; typing a path still works.
        });
      return () => {
        cancelled = true;
      };
    }, [rootsRequest]);

    const workspace = useWorkspace(view.active.workspace ?? "");
    const layout = useWorkspaceLayout(view.active.workspace?.id ?? "");

    const applyListing = useCallback(
      (requestPath: string, listing: Listing, resolvedPath?: string) => {
        if (resolvedPath !== undefined) {
          setListings((prev) => {
            const next = new Map(prev);
            next.set(resolvedPath, listing);
            return next;
          });
          setRootResolved((current) => current ?? resolvedPath);
          setExpanded((prev) => {
            if (prev.has(resolvedPath)) return prev;
            const next = new Set(prev);
            next.add(resolvedPath);
            return next;
          });
        } else {
          setListings((prev) => {
            const next = new Map(prev);
            next.set(requestPath, listing);
            return next;
          });
          setExpanded((prev) => {
            if (prev.has(requestPath)) return prev;
            const next = new Set(prev);
            next.add(requestPath);
            return next;
          });
        }
      },
      [],
    );

    /** Fetches a directory listing unless one is already in flight or cached. */
    const ensureListing = useCallback(
      (requestPath: string, options?: { force?: boolean }) => {
        const force = options?.force ?? false;
        if (pending.current.has(requestPath)) return;
        if (!force && listings.get(requestPath)?.status === "ready") return;
        pending.current.add(requestPath);
        if (force) {
          setListings((prev) => {
            const next = new Map(prev);
            next.set(requestPath, { status: "loading" });
            return next;
          });
        }
        list({ path: requestPath })
          .then((res) => {
            applyListing(
              requestPath,
              {
                status: "ready",
                entries: res.entries,
                truncated: res.truncated,
                error: res.error,
              },
              res.path,
            );
          })
          .catch((error) => {
            applyListing(requestPath, {
              status: "ready",
              entries: [],
              truncated: false,
              error: toErrorMessage(error),
            });
          })
          .finally(() => {
            pending.current.delete(requestPath);
          });
      },
      [applyListing, list, listings],
    );

    // Load (or reload) the root directory whenever the root changes or a mutation asks for it.
    useEffect(() => {
      setRootListing({ status: "loading" });
      setRootResolved(null);
      pending.current.delete(root);
      list({ path: root })
        .then((res) => {
          setRootResolved(res.path);
          setExpanded((prev) => {
            if (prev.has(res.path)) return prev;
            const next = new Set(prev);
            next.add(res.path);
            return next;
          });
          setRootListing({
            status: "ready",
            entries: res.entries,
            truncated: res.truncated,
            error: res.error,
          });
        })
        .catch((error) => {
          setRootResolved(root);
          setRootListing({
            status: "ready",
            entries: [],
            truncated: false,
            error: toErrorMessage(error),
          });
        });
    }, [list, root, rootTick]);

    const toggleHidden = useCallback(() => {
      setHideHidden((prev) => {
        const next = !prev;
        saveHideHidden(next);
        return next;
      });
    }, []);

    const changeRoot = useCallback(
      (next: string, note?: string) => {
        const cleaned = next.trim();
        if (!cleaned) return;
        setRootsOpen(false);
        setPathDraft("");
        setRoot(cleaned);
        saveRoot(cleaned);
        if (note) toast.show(note);
      },
      [toast],
    );

    const toggleDir = useCallback(
      (dirPath: string) => {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(dirPath)) {
            next.delete(dirPath);
            return next;
          }
          next.add(dirPath);
          return next;
        });
        ensureListing(dirPath);
      },
      [ensureListing],
    );

    const refreshAll = useCallback(() => {
      setRootTick((tick) => tick + 1);
      for (const key of listings.keys()) {
        ensureListing(key, { force: true });
      }
    }, [ensureListing, listings]);

    /**
     * Runs a mutating RPC: success toast, prune of listings under `pruneUnder` (the deleted or
     * renamed subtree), root reload, and forced refreshes of the parents that changed.
     */
    const runMutation = useCallback(
      (
        action: Promise<unknown>,
        okMessage: string,
        refreshPaths: readonly string[],
        pruneUnder?: string,
      ): Promise<void> => {
        return action
          .then(() => {
            toast.show(okMessage);
            if (pruneUnder) {
              setListings((prev) => {
                const next = new Map(prev);
                for (const key of next.keys()) {
                  if (key === pruneUnder || key.startsWith(`${pruneUnder}/`)) next.delete(key);
                }
                return next;
              });
            }
            setRootTick((tick) => tick + 1);
            for (const path of refreshPaths) {
              if (path) ensureListing(path, { force: true });
            }
          })
          .catch((error) => {
            toast.error(toErrorMessage(error));
          });
      },
      [ensureListing, toast],
    );

    /** Opens the context menu for a row; `placement` is null for the native long-press path. */
    const openMenu = useCallback((row: TreeRow, placement: ContextPosition | null) => {
      const container = placement ? (measureContainer?.(containerRef.current) ?? null) : null;
      const kind = row.kind === "note" ? "file" : row.kind;
      const parent = kind === "file" ? (parentOf(row.path) ?? row.path) : row.path;
      setMenu({
        target: { name: row.name, path: row.path, kind },
        parent,
        placement,
        container,
      });
    }, []);

    const openFile = useCallback(
      (absolutePath: string) => {
        if (!view.active.workspace) {
          toast.error("Open a workspace first — files open in its editor.");
          return;
        }
        try {
          layout.open({
            panelId: "paseo/file",
            params: { path: displayPath(absolutePath, info?.home ?? null) },
          });
          if (view.layout.compact) view.dismiss();
        } catch (error) {
          toast.error(`Could not open the file: ${toErrorMessage(error)}`);
        }
      },
      [info?.home, layout, toast, view],
    );

    const quickRoots = useMemo<QuickRoot[]>(() => {
      const found: QuickRoot[] = [
        { key: "home", label: "Home", path: "~", icon: "Home" },
        { key: "filesystem", label: "File system", path: "/", icon: "HardDrive" },
      ];
      if (info?.projects) {
        found.push({
          key: "projects",
          label: "Projects",
          path: displayPath(info.projects, info.home),
          icon: "FolderGit2",
        });
      }
      if (workspace) {
        found.push({
          key: "workspace",
          label: workspace.name || "Workspace",
          path: displayPath(workspace.directory, info?.home ?? null),
          icon: "Briefcase",
        });
        const projectRoot = workspace.projectRootPath;
        if (projectRoot && projectRoot !== workspace.directory) {
          found.push({
            key: "project-root",
            label: workspace.projectDisplayName ?? "Project root",
            path: displayPath(projectRoot, info?.home ?? null),
            icon: "FolderGit2",
          });
        }
      }
      return found;
    }, [info, workspace]);

    const rows = useMemo<TreeRow[]>(() => {
      const result: TreeRow[] = [];
      const rootPath = rootResolved ?? root;
      const rootExpanded = rootListing.status === "ready" && expanded.has(rootPath);

      result.push({
        key: `root:${root}`,
        path: rootPath,
        name: root,
        kind: "root",
        depth: 0,
        expanded: rootExpanded,
        loading: rootListing.status === "loading",
        truncated: rootListing.status === "ready" && rootListing.truncated,
        error: rootListing.status === "ready" ? rootListing.error : null,
      });

      const walk = (entries: readonly FsEntry[], depth: number) => {
        for (const entry of entries) {
          if (!isVisibleEntry(entry.name, hideHidden)) continue;
          if (entry.kind === "file") {
            result.push({
              key: entry.path,
              path: entry.path,
              name: entry.name,
              kind: "file",
              depth,
              expanded: false,
              loading: false,
              truncated: false,
              error: null,
            });
            continue;
          }
          const isOpen = expanded.has(entry.path);
          const listing = listings.get(entry.path);
          result.push({
            key: entry.path,
            path: entry.path,
            name: entry.name,
            kind: "directory",
            depth,
            expanded: isOpen,
            loading: isOpen && listing?.status !== "ready",
            truncated: listing?.status === "ready" ? listing.truncated : false,
            error: listing?.status === "ready" ? listing.error : null,
          });
          if (isOpen && listing?.status === "ready") {
            const visible = listing.entries.filter((entry) => isVisibleEntry(entry.name, hideHidden));
            if (visible.length === 0 && !listing.error && !listing.truncated) {
              result.push({
                key: `empty:${entry.path}`,
                path: entry.path,
                name: "empty",
                kind: "note",
                note: "empty",
                depth: depth + 1,
                expanded: false,
                loading: false,
                truncated: false,
                error: null,
              });
            }
            walk(visible, depth + 1);
            if (listing.truncated) {
              result.push({
                key: `truncated:${entry.path}`,
                path: entry.path,
                name: "truncated",
                kind: "note",
                note: "… more entries hidden",
                depth: depth + 1,
                expanded: false,
                loading: false,
                truncated: false,
                error: null,
              });
            }
            if (listing.error) {
              result.push({
                key: `error:${entry.path}`,
                path: entry.path,
                name: "error",
                kind: "note",
                note: listing.error,
                depth: depth + 1,
                expanded: false,
                loading: false,
                truncated: false,
                error: listing.error,
              });
            }
          }
        }
      };

      if (rootExpanded && rootListing.status === "ready") {
        const visibleRootEntries = rootListing.entries.filter((entry) =>
          isVisibleEntry(entry.name, hideHidden),
        );
        if (visibleRootEntries.length === 0 && !rootListing.error && !rootListing.truncated) {
          result.push({
            key: "empty:root",
            path: rootPath,
            name: "empty",
            kind: "note",
            note: "empty",
            depth: 1,
            expanded: false,
            loading: false,
            truncated: false,
            error: null,
          });
        }
        walk(visibleRootEntries, 1);
        if (rootListing.truncated) {
          result.push({
            key: "truncated:root",
            path: rootPath,
            name: "truncated",
            kind: "note",
            note: "… more entries hidden",
            depth: 1,
            expanded: false,
            loading: false,
            truncated: false,
            error: null,
          });
        }
        if (rootListing.error) {
          result.push({
            key: "error:root",
            path: rootPath,
            name: "error",
            kind: "note",
            note: rootListing.error,
            depth: 1,
            expanded: false,
            loading: false,
            truncated: false,
            error: rootListing.error,
          });
        }
      }
      return result;
    }, [expanded, hideHidden, listings, root, rootListing, rootResolved]);

    const colors = theme.colors;
    const fontSmall = theme.fontSize?.sm ?? 11;
    const fontBase = theme.fontSize?.base ?? 13;

    const pressRow = useCallback(
      (row: TreeRow) => {
        if (row.kind === "file") {
          openFile(row.path);
        } else if (row.kind === "root") {
          if (rootListing.status === "loading") return;
          setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(row.path)) next.delete(row.path);
            else next.add(row.path);
            return next;
          });
        } else if (row.kind === "directory") {
          // Symlink loops (a link pointing at its own ancestor) could otherwise nest forever.
          if (row.depth >= 48) {
            toast.show("Too deeply nested — set this folder as the root instead.");
            return;
          }
          toggleDir(row.path);
        }
      },
      [openFile, rootListing.status, toast, toggleDir],
    );

    const submitDraft = useCallback(() => {
      changeRoot(pathDraft);
    }, [changeRoot, pathDraft]);

    const renderItem = useCallback(
      ({ item }: { item: TreeRow }) => {
        const attachMenu = attachContextMenu;
        const indent = 8 + item.depth * 12;
        if (item.kind === "note") {
          return (
            <View
              style={{
                height: ROW_HEIGHT,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: indent + 16,
                paddingRight: 8,
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: item.error
                    ? colors.statusDanger
                    : colors.foregroundMuted,
                  fontSize: fontSmall,
                }}
              >
                {item.note}
              </Text>
            </View>
          );
        }
        const isDir = item.kind !== "file";
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${isDir ? "Toggle" : "Open"} ${item.name}`}
            onPress={() => pressRow(item)}
            onLongPress={() => openMenu(item, null)}
            ref={
              attachMenu
                ? (node) => attachMenu(node, (position) => openMenu(item, position))
                : undefined
            }
            style={({ pressed }) => ({
              minHeight: ROW_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingLeft: indent,
              paddingRight: 8,
              backgroundColor: pressed ? colors.surface2 : undefined,
            })}
          >
            {isDir ? (
              <>
                {item.loading ? (
                  <ActivityIndicator size="small" color={colors.foregroundMuted} />
                ) : (
                  <Icon
                    name={item.expanded ? "ChevronDown" : "ChevronRight"}
                    size={12}
                    color={colors.foregroundMuted}
                  />
                )}
                <Icon
                  name={item.expanded ? "FolderOpen" : "Folder"}
                  size={13}
                  color={colors.accent ?? colors.foreground}
                />
              </>
            ) : (
              <Icon name={fileIconName(item.name)} size={13} color={colors.foregroundMuted} />
            )}
            <Text
              numberOfLines={1}
              style={{
                color: colors.foreground,
                fontSize: item.kind === "root" ? fontBase : 12,
                lineHeight: 16,
                flexShrink: 1,
              }}
            >
              {item.name}
            </Text>
          </Pressable>
        );
      },
      [
        colors,
        fontBase,
        fontSmall,
        openMenu,
        pressRow,
      ],
    );

    const goUp = useCallback(() => {
      const parent = rootResolved ? parentOf(rootResolved) : null;
      if (parent) changeRoot(parent);
    }, [changeRoot, rootResolved]);

    return (
      <View ref={containerRef} style={{ flex: 1, minHeight: 0 }}>
        {view.layout.compact ? (
          <View style={{ paddingHorizontal: 4, paddingTop: 2 }}>
            <SwitchChips theme={theme} />
          </View>
        ) : null}

        {/* Root bar: current root, up, refresh, picker toggle. */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            paddingHorizontal: 8,
            paddingTop: 2,
            paddingBottom: 4,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose tree root"
            onPress={() => setRootsOpen((open) => !open)}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingVertical: 4,
              paddingHorizontal: 4,
              borderRadius: 6,
              backgroundColor: pressed ? colors.surface1 : "transparent",
            })}
          >
            <Icon name="FolderTree" size={13} color={colors.accent ?? colors.foreground} />
            <Text
              numberOfLines={1}
              style={{ color: colors.foreground, fontSize: fontSmall, flexShrink: 1 }}
            >
              {root}
            </Text>
            <Icon name="ChevronsUpDown" size={12} color={colors.foregroundMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Parent directory"
            onPress={goUp}
            hitSlop={4}
            style={{ padding: 4, borderRadius: 6 }}
          >
            <Icon name="ArrowUp" size={14} color={colors.foregroundMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hideHidden ? "Show hidden files" : "Hide hidden files"}
            onPress={toggleHidden}
            hitSlop={4}
            style={{ padding: 4, borderRadius: 6 }}
          >
            <Icon
              name={hideHidden ? "EyeOff" : "Eye"}
              size={14}
              color={hideHidden ? (colors.accent ?? colors.foreground) : colors.foregroundMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh tree"
            onPress={refreshAll}
            hitSlop={4}
            style={{ padding: 4, borderRadius: 6 }}
          >
            <Icon name="RefreshCw" size={14} color={colors.foregroundMuted} />
          </Pressable>
        </View>

        {/* Root picker: quick locations plus a free-form path. */}
        {rootsOpen ? (
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 6,
              gap: 2,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              backgroundColor: colors.surface1,
            }}
          >
            {quickRoots.map((quick) => (
              <Pressable
                key={quick.key}
                accessibilityRole="button"
                accessibilityLabel={`Root: ${quick.label}`}
                onPress={() => changeRoot(quick.path)}
                style={({ pressed }) => ({
                  minHeight: ROW_HEIGHT,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 6,
                  borderRadius: 6,
                  backgroundColor: pressed ? colors.surface2 : "transparent",
                })}
              >
                <Icon name={quick.icon} size={13} color={colors.foregroundMuted} />
                <Text
                  numberOfLines={1}
                  style={{ color: colors.foreground, fontSize: fontSmall, flexShrink: 1 }}
                >
                  {quick.label}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: colors.foregroundMuted, fontSize: fontSmall, flexShrink: 2 }}
                >
                  {quick.path}
                </Text>
              </Pressable>
            ))}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 6,
                paddingTop: 4,
              }}
            >
              <TextInput
                value={pathDraft}
                onChangeText={setPathDraft}
                onSubmitEditing={submitDraft}
                placeholder="/absolute or ~/path"
                placeholderTextColor={colors.foregroundMuted}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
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
                accessibilityLabel="Set root from path"
                onPress={submitDraft}
                hitSlop={4}
                style={{ padding: 4 }}
              >
                <Icon name="CornerDownLeft" size={14} color={colors.accent ?? colors.foreground} />
              </Pressable>
            </View>
          </View>
        ) : null}

        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderItem}
          initialNumToRender={24}
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{ paddingBottom: 12 }}
        />

        {menu ? (
          <ContextMenu
            theme={theme}
            target={menu.target}
            parent={menu.parent}
            placement={menu.placement}
            container={menu.container}
            onClose={() => setMenu(null)}
            onOpen={() => {
              setMenu(null);
              openFile(menu.target.path);
            }}
            onCreate={(name, kind) =>
              runMutation(
                createEntry({ parent: menu.parent, name, kind }),
                kind === "file" ? `Created ${name}` : `Created folder ${name}`,
                [menu.parent],
              )
            }
            onRename={(name) =>
              runMutation(
                renameEntry({ path: menu.target.path, name }),
                `Renamed to ${name}`,
                [menu.parent],
                menu.target.kind === "directory" ? menu.target.path : undefined,
              )
            }
            onDelete={() =>
              runMutation(
                deleteEntry({ path: menu.target.path }),
                `Deleted ${menu.target.name}`,
                [menu.parent],
                menu.target.path,
              )
            }
          />
        ) : null}
      </View>
    );
  }

  return FilesView;
}

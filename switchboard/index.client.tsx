import type { PluginClientContext } from "@getpaseo/plugin/client";
import { McpServersSettings } from "./client/settings-screen";
import { SwitchboardPopover, type SwitchboardStats } from "./client/popover";
import { registerSidebarChip } from "./client/sidebar-chip";
import { NewSessionSwitchboardItem } from "./client/new-session-button";
import { statsRpc } from "./shared/rpc";
import type { SwitchboardStatsData } from "./shared/rpc";

const BUTTON_ID = "switchboard";

export default function contribute(client: PluginClientContext) {
  // Экран управления MCP-серверами: Settings → Plugins → Switchboard.
  client.addSettingsScreen({ id: "switchboard", title: "Switchboard", icon: "SlidersHorizontal", Component: McpServersSettings });
  const cleanupSidebarChip = registerSidebarChip(client);
  client.addNewWorkspaceItem({ id: "switchboard", Component: NewSessionSwitchboardItem });

  // Чип в шапке каждого воркспейса.
  const buttons = new Map<
    string,
    ReturnType<typeof client.addHeaderButton>
  >();
  let lastStats: SwitchboardStatsData | undefined;
  const lastLabel = new Map<string, string>();
  let releaseList: (() => void) | undefined;
  let disposed = false;

  function label(stats: { active: number; mcpOn: number }): string {
    return `${stats.active} инстр. · ${stats.mcpOn} MCP`;
  }

  /** Обновляет лейбл только при реальном изменении — рвёт возможные циклы рендера. */
  function setLabel(workspaceId: string, stats: { active: number; mcpOn: number }) {
    const l = label(stats);
    if (lastLabel.get(workspaceId) === l) return;
    lastLabel.set(workspaceId, l);
    buttons.get(workspaceId)?.update({ label: l });
  }

  async function seedLabels() {
    try {
      lastStats = await client.rpc(statsRpc, {});
      for (const [wsId] of buttons) setLabel(wsId, lastStats);
    } catch {
      // чип останется с прошлым значением
    }
  }

  function ensureButton(workspaceId: string) {
    if (buttons.has(workspaceId) || disposed) return;
    const reg = client.addHeaderButton({
      id: BUTTON_ID,
      workspaceId,
      button: {
        title: "Switchboard",
        icon: "SlidersHorizontal",
        label: lastLabel.get(workspaceId) ?? (lastStats ? label(lastStats) : "…"),
        behavior: {
          kind: "popover",
          Content: (props) => (
            <SwitchboardPopover {...props} onStats={(stats) => setLabel(workspaceId, stats)} />
          ),
        },
      },
    });
    buttons.set(workspaceId, reg);
  }

  function applyList(result: unknown) {
    const list = (result as { entries?: { id: string }[] })?.entries ?? [];
    const ids = new Set(list.map((w) => w.id));
    const added = buttons.size;
    for (const id of ids) ensureButton(id);
    if (buttons.size !== added) void seedLabels();
    for (const [id, reg] of buttons) {
      if (!ids.has(id)) {
        reg.remove();
        buttons.delete(id);
      }
    }
  }

  void (async () => {
    try {
      const res = await (client.paseo as any).workspaces.list({ subscribe: {} });
      applyList(res);
      void seedLabels();
      const sub = res?.subscription;
      if (sub?.subscribe) {
        sub.subscribe({
          snapshot: applyList,
          // wire-updates приходят частичными (изменения отдельных воркспейсов) —
          // по ним нельзя перестраивать кнопки.
          update: () => {},
          error: () => {},
        });
        releaseList = () => {
          try {
            sub.release?.();
          } catch {}
        };
      }
    } catch (e) {
      console.error("[switchboard] workspace list failed", e);
    }
  })();

  // Настройки читаем на клиенте (для будующей индикации до открытия поповера).

  return () => {
    disposed = true;
    cleanupSidebarChip();
    for (const reg of buttons.values()) reg.remove();
    buttons.clear();
    releaseList?.();
  };
}

import { useEffect, useState } from "react";
import { useRpc, type PluginClientContext, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { SwitchboardPopover } from "./popover";
import { statsRpc } from "../shared/rpc";

/**
 * Глобальный чип в футере сайдбара: виден на любом экране, включая черновик
 * новой сессии (там header-кнопки нет — у черновика ещё нет workspaceId).
 * Клик открывает тот же поповер с вкладками Инструменты/MCP.
 */
function FooterItem(props: PluginSidebarItemProps) {
  const fetchStats = useRpc(statsRpc);
  const [counts, setCounts] = useState<{ active: number; mcpOn: number } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const s = await fetchStats({});
        setCounts({ active: s.active, mcpOn: s.mcpOn });
      } catch {
        // оставляем прошлые значения
      }
    })();
  }, [fetchStats]);

  const label = counts ? `${counts.active} инстр · ${counts.mcpOn} MCP` : "…";

  return (
    <SidebarRow
      id="switchboard"
      icon="SlidersHorizontal"
      label={label}
      onPress={() => {
        props.openPopover((pop) => (
          <SwitchboardPopover
            theme={pop.theme}
            layout={pop.layout}
            onStats={(s) => setCounts({ active: s.active, mcpOn: s.mcpOn })}
          />
        ));
      }}
    />
  );
}

export function registerSidebarChip(client: PluginClientContext) {
  return client.addSidebarFooterItem({
    id: "switchboard",
    title: "Switchboard",
    Component: FooterItem,
  });
}

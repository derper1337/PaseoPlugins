import type { PluginServerContext } from "@getpaseo/plugin/server";
import { mcpHealthRpc, statsRpc, diagRpc } from "./shared/rpc";
import { switchboardSettings } from "./shared/settings";
import { FIXED_TOKENS, GROUPS, PROVIDER_ID, TOOLS } from "./shared/catalog";
import { probeServers } from "./server/probe";

/** `${VAR}` → значение из окружения демона; отсутствующая переменная → "". */
function resolveVars(input: string): string {
  return input.replace(/\$\{(\w+)\}/g, (_m, key: string) => process.env[key] ?? "");
}

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(switchboardSettings);

  // Health-проба MCP-серверов (RPC из поповера).
  server.handle(mcpHealthRpc, async () => {
    const state = await settings.read();
    const servers = state.status === "ready" ? state.values.servers : [];
    const enabled = servers.filter((s) => s.enabled);
    const items = await probeServers(enabled);
    const byId = new Map(items.map((i) => [i.id, i]));
    return {
      items: servers.map((s) =>
        byId.get(s.id) ?? { id: s.id, status: "unknown" as const, tools: null, error: null },
      ),
    };
  });

  // Диагностика с клиента (прессы тоглов, результаты патчей) — в stdout/daemon.log.
  server.handle(diagRpc, (input) => {
    console.log("[switchboard:diag]", input.event, input.detail ?? "");
    return { ok: true };
  });

  // Сводка для чипа/поповера: daemon config + settings документа.
  server.handle(statsRpc, async (_input, { paseo }) => {
    const state = await settings.read();
    const servers = state.status === "ready" ? state.values.servers : [];

    const groups: Record<string, boolean> = {};
    let disabled: string[] = [];
    try {
      const cfg: any = await (paseo as any).config?.get?.();
      const c = cfg?.config ?? {};
      for (const g of GROUPS) groups[g.id] = c?.tools?.groups?.[g.id] ?? true;
      const dt = c?.providers?.[PROVIDER_ID]?.paseoTools?.disabledTools;
      disabled = Array.isArray(dt) ? dt : [];
    } catch {
      for (const g of GROUPS) groups[g.id] = true;
    }

    const active = TOOLS.filter((t) => (groups[t.g] ?? true) && !disabled.includes(t.name)).length;
    const after =
      FIXED_TOKENS +
      GROUPS.filter((g) => groups[g.id] ?? true).reduce((s, g) => s + g.tok, 0) -
      TOOLS.filter((t) => (groups[t.g] ?? true) && disabled.includes(t.name)).reduce((s, t) => s + t.tok, 0);

    return {
      groups,
      disabled,
      servers: servers.map((s) => ({ id: s.id, name: s.name, enabled: s.enabled })),
      active,
      total: TOOLS.length,
      mcpOn: servers.filter((s) => s.enabled).length,
      after,
    };
  });

  // Инъекция включённых MCP-серверов в каждую открываемую сессию агента.
  server.addHook("agent.open.before", async ({ request }) => {
    const state = await settings.read();
    if (state.status !== "ready") return undefined;
    const enabled = state.values.servers.filter((s) => s.enabled);
    if (enabled.length === 0) return undefined;

    const caps = (request as { capabilities?: { mcpServers?: boolean; appendSystemPrompt?: boolean } })
      .capabilities;
    if (!caps?.mcpServers) return undefined;

    const existing = (request as { mcpServers?: Record<string, unknown> }).mcpServers ?? {};
    const mcpServers: Record<string, unknown> = { ...existing };
    for (const s of enabled) {
      const spec = s.spec;
      if (spec.type === "stdio") {
        mcpServers[s.name] = {
          type: "stdio",
          command: resolveVars(spec.command),
          args: spec.args.map(resolveVars),
          env: Object.fromEntries(spec.env.map((e) => [e.key, resolveVars(e.value)])),
        };
      } else {
        mcpServers[s.name] = { type: spec.type, url: resolveVars(spec.url) };
      }
    }

    const out = { ...request, mcpServers } as typeof request & {
      appendSystemPrompt?: string[];
    };
    if (caps.appendSystemPrompt && state.values.appendUsageHint) {
      const names = enabled.map((s) => s.name).join(", ");
      out.appendSystemPrompt = [
        ...((request as { appendSystemPrompt?: string[] }).appendSystemPrompt ?? []),
        `Подключены MCP-серверы: ${names}. Их инструменты доступны в этой сессии — используй их, когда они подходят задаче.`,
      ];
    }
    return out;
  });

  return () => {};
}

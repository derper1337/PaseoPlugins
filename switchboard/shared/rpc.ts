import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export type McpHealthStatus = "ok" | "unreachable" | "unknown";

export const mcpHealthRpc = defineRpc({
  name: "switchboard.mcp-health",
  input: z.object({}),
  output: z.object({
    items: z.array(
      z.object({
        id: z.string(),
        status: z.enum(["ok", "unreachable", "unknown"]),
        /** Число инструментов; null — не удалось определить (например, для stdio). */
        tools: z.number().nullable(),
        error: z.string().nullable(),
      }),
    ),
  }),
});

export type McpHealthItem = z.infer<typeof mcpHealthRpc.output>["items"][number];

/** Сводка для чипа и поповера: считается на сервере (config + settings). */
export const statsRpc = defineRpc({
  name: "switchboard.stats",
  input: z.object({}),
  output: z.object({
    groups: z.record(z.string(), z.boolean()),
    disabled: z.array(z.string()),
    servers: z.array(z.object({ id: z.string(), name: z.string(), enabled: z.boolean() })),
    active: z.number(),
    total: z.number(),
    mcpOn: z.number(),
    after: z.number(),
  }),
});
export type SwitchboardStatsData = z.infer<typeof statsRpc.output>;

/**
 * Диагностика с клиента: события пишутся сервером в stdout (daemon.log).
 * Нужно для разбора «мёртвых» тоглов в клиенте пользователя: видно, доходят ли
 * прессы и чем заканчиваются патчи config/settings.
 */
export const diagRpc = defineRpc({
  name: "switchboard.diag",
  input: z.object({ event: z.string(), detail: z.string().optional() }),
  output: z.object({ ok: z.boolean() }),
});

import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

const EnvVarSchema = z.object({
  key: z.string().min(1),
  /** Только `${VAR}`-ссылки; значения резолвятся из окружения демона при инъекции. */
  value: z.string(),
});

const SpecSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("stdio"),
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.array(EnvVarSchema).default([]),
  }),
  z.object({
    type: z.literal("http"),
    url: z.string().min(1),
  }),
  z.object({
    type: z.literal("sse"),
    url: z.string().min(1),
  }),
]);

export type McpSpec = z.infer<typeof SpecSchema>;
export type McpServerEntry = z.infer<typeof ServerSchema>;

const ServerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  enabled: z.boolean().default(true),
  spec: SpecSchema,
});

/**
 * Документ настроек плагина (host-scope): декларации внешних MCP-серверов.
 * Секреты в документ не пишутся — в env только `${VAR}`-ссылки.
 */
export const switchboardSettings = defineSettings({
  id: "switchboard",
  scope: "host",
  version: 1,
  schema: z.object({
    servers: z.array(ServerSchema).default([]),
    appendUsageHint: z.boolean().default(true),
  }),
});

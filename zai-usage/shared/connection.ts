import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Настройки подключения. Секрет НИКОГДА не хранится здесь: значение резолвится
 * в момент запроса через `sudo -n /usr/local/bin/vk-secret <mode>` и живёт
 * только в памяти процесса демона до завершения fetch.
 */
export const zaiConnection = defineSettings({
  id: "connection",
  scope: "host",
  version: 1,
  schema: z.object({
    /** База API Z.AI (без завершающего слэша); эндпоинт квоты: /api/monitor/usage/quota/limit. */
    baseUrl: z.string().default("https://api.z.ai"),
    /** Какой секрет vk-secret использовать как ключ API. */
    secretMode: z.enum(["key", "token"]).default("key"),
    /** Формат заголовка Authorization: raw (как в официальном скрипте Z.AI) или Bearer. */
    authScheme: z.enum(["raw", "bearer"]).default("raw"),
  }),
});

/** Вход fetch: конфиг подключения (без секретов), валидируется Paseo перед вызовом. */
export const connectionInput = z
  .object({
    baseUrl: z.string().min(1),
    secretMode: z.enum(["key", "token"]),
    authScheme: z.enum(["raw", "bearer"]),
  })
  .strict();

export type ConnectionInput = z.infer<typeof connectionInput>;
export type ConnectionValues = z.output<typeof zaiConnection.schema>;

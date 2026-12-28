import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  unavailable,
  windowFromUsedPct,
  type UsageBalance,
  type UsageReport,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";
import type { ConnectionInput } from "../shared/connection";

const execFileAsync = promisify(execFile);

/**
 * Резолвит значение секрета через vk-secret (root:600 → ~/.secrets.env).
 * Значение существует в единственной копии на диске; сюда попадает только
 * в память процесса. Значение НИКОГДА не попадает в сообщения об ошибках,
 * логи и исключения: при сбое наружу отдаётся только stderr vk-secret.
 */
async function resolveSecret(mode: "key" | "token"): Promise<string> {
  let stdout = "";
  try {
    const result = await execFileAsync(
      "/usr/bin/sudo",
      ["-n", "/usr/local/bin/vk-secret", mode],
      { encoding: "utf8", timeout: 10_000, maxBuffer: 64 * 1024 },
    );
    stdout = result.stdout;
  } catch (err) {
    const e = err as { code?: number | string; stderr?: string };
    const detail =
      (e.stderr ?? "").trim().slice(0, 200) || `exit code ${e.code ?? "unknown"}`;
    throw new Error(`vk-secret ${mode} failed: ${detail}`);
  }
  const value = stdout.trim();
  if (!value) throw new Error(`vk-secret ${mode} returned an empty value`);
  return value;
}

interface ZaiLimit {
  type?: string;
  unit?: number;
  number?: number;
  usage?: number;
  currentValue?: number;
  remaining?: number;
  percentage?: number;
  nextResetTime?: number | string;
}

interface ZaiQuotaResponse {
  success?: boolean;
  data?: { limits?: ZaiLimit[]; level?: string };
}

/**
 * Коды unit из ответа Z.AI, наблюдаемые на аккаунте GLM Coding Plan:
 * 3 = часы, 6 = недели. Неизвестные коды не угадываем — нейтральное имя
 * окна без durationSeconds (правило именования окон Paseo).
 */
const UNIT_BY_CODE: Record<number, { one: string; seconds: number; short: string }> = {
  3: { one: "hour", seconds: 3600, short: "h" },
  6: { one: "week", seconds: 604800, short: "w" },
};

function quotaUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/api/monitor/usage/quota/limit`;
}

export async function fetchZaiQuota(input: ConnectionInput): Promise<UsageReport> {
  const secret = await resolveSecret(input.secretMode);

  const headers: Record<string, string> = {
    Authorization: input.authScheme === "bearer" ? `Bearer ${secret}` : secret,
    Accept: "application/json",
    "Accept-Language": "en-US,en",
    "Content-Type": "application/json",
  };

  let res: Response;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 15_000);
  try {
    res = await fetch(quotaUrl(input.baseUrl), { headers, signal: timeout.signal });
  } catch (err) {
    // message у fetch не содержит заголовков — секрет не утекает
    throw new Error(
      `Z.AI usage API unreachable: ${err instanceof Error ? err.message : "network error"}`,
    );
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401 || res.status === 403) {
    return unavailable({ kind: "rejected", status: res.status });
  }
  if (!res.ok) throw new Error(`Z.AI usage API: HTTP ${res.status}`);

  let body: ZaiQuotaResponse;
  try {
    body = (await res.json()) as ZaiQuotaResponse;
  } catch {
    throw new Error("Z.AI usage API returned a non-JSON response");
  }

  const limits = body?.data?.limits;
  if (!Array.isArray(limits)) {
    throw new Error("Z.AI usage API response has no limits data");
  }
  if (limits.length === 0) {
    return unavailable({
      kind: "no_quota",
      detail: "Z.AI reported no quota limits for this account",
    });
  }

  const level = typeof body?.data?.level === "string" ? body.data.level : "";
  const planLabel = level ? `GLM Coding Plan · ${level}` : "GLM Coding Plan";

  const windows: UsageWindow[] = [];
  const balances: UsageBalance[] = [];

  for (const limit of limits) {
    const unit = typeof limit.unit === "number" ? UNIT_BY_CODE[limit.unit] : undefined;
    const count =
      typeof limit.number === "number" && limit.number > 0 ? limit.number : undefined;

    const id = unit && count ? `credit-${count}${unit.short}` : `credit-u${limit.unit ?? 0}n${limit.number ?? 0}`;
    const label = unit && count
      ? `Credits · ${count} ${count === 1 ? unit.one : `${unit.one}s`}`
      : `Credits · ${typeof limit.type === "string" && limit.type ? limit.type : "period"}`;
    const shortLabel = unit && count ? `${count}${unit.short}` : undefined;

    const percentage =
      typeof limit.percentage === "number" ? limit.percentage : null;
    const resetsAt = limit.nextResetTime
      ? new Date(Number(limit.nextResetTime)).toISOString()
      : null;

    windows.push(
      windowFromUsedPct({
        id,
        label,
        shortLabel,
        summary: true,
        utilizationPct: percentage,
        durationSeconds: unit && count ? unit.seconds * count : undefined,
        resetsAt,
      }),
    );

    if (
      typeof limit.remaining === "number" ||
      typeof limit.usage === "number" ||
      typeof limit.currentValue === "number"
    ) {
      balances.push({
        id,
        label,
        shortLabel: shortLabel ?? "cr",
        unit: "credits",
        limit: typeof limit.usage === "number" ? limit.usage : null,
        used: typeof limit.currentValue === "number" ? limit.currentValue : null,
        remaining: typeof limit.remaining === "number" ? limit.remaining : null,
        resetsAt,
      });
    }
  }

  return { status: "available", planLabel, windows, balances };
}

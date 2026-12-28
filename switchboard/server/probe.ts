import { execFile } from "node:child_process";
import type { McpServerEntry } from "../shared/settings";
import type { McpHealthItem } from "../shared/rpc";

const TTL_MS = 60_000;

/** AbortSignal.timeout может отсутствовать в типах/рантайме — страхуемся. */
function timeoutSignal(ms: number): AbortSignal {
  try {
    return (AbortSignal as unknown as { timeout(ms: number): AbortSignal }).timeout(ms);
  } catch {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), ms).unref?.();
    return ctrl.signal;
  }
}
const cache = new Map<string, { at: number; res: McpHealthItem }>();

/** Здоровье серверов с кэшем: http/sse — MCP initialize + tools/list; stdio — наличие команды. */
export async function probeServers(servers: McpServerEntry[]): Promise<McpHealthItem[]> {
  const now = Date.now();
  const out: McpHealthItem[] = [];
  for (const s of servers) {
    const hit = cache.get(s.id);
    if (hit && now - hit.at < TTL_MS) {
      out.push(hit.res);
      continue;
    }
    let res: McpHealthItem;
    try {
      res = await probeOne(s);
    } catch (e) {
      res = { id: s.id, status: "unreachable", tools: null, error: short(e) };
    }
    cache.set(s.id, { at: now, res });
    out.push(res);
  }
  return out;
}

function short(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.slice(0, 160);
}

async function probeOne(s: McpServerEntry): Promise<McpHealthItem> {
  const spec = s.spec;
  if (spec.type === "stdio") {
    const exe = spec.command.trim().split(/\s+/)[0];
    const found = await new Promise<boolean>((resolve) => {
      execFile("bash", ["-lc", `command -v -- '${exe.replaceAll("'", "")}'`], (err) => resolve(!err));
    });
    return found
      ? { id: s.id, status: "ok", tools: null, error: null }
      : { id: s.id, status: "unreachable", tools: null, error: `команда не найдена: ${exe}` };
  }

  // http (streamable) / sse: JSON-RPC initialize, затем tools/list (best effort).
  const url = spec.url;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const init = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "switchboard", version: "1.0.0" },
      },
    }),
    signal: timeoutSignal(3500),
  });
  if (!init.ok) throw new Error(`HTTP ${init.status}`);

  const sid = init.headers.get("mcp-session-id");
  const callHeaders: Record<string, string> = { ...headers };
  if (sid) callHeaders["mcp-session-id"] = sid;

  if (sid) {
    try {
      await fetch(url, {
        method: "POST",
        headers: callHeaders,
        body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        signal: timeoutSignal(1500),
      });
    } catch {
      // не критично
    }
  }

  let tools: number | null = null;
  try {
    const tl = await fetch(url, {
      method: "POST",
      headers: callHeaders,
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      signal: timeoutSignal(3500),
    });
    const text = await tl.text();
    const json = (tl.headers.get("content-type") ?? "").includes("text/event-stream")
      ? parseSseData(text)
      : JSON.parse(text);
    const list = json?.result?.tools;
    tools = Array.isArray(list) ? list.length : null;
  } catch {
    // tools/list необязателен для статуса ok
  }
  return { id: s.id, status: "ok", tools, error: null };
}

/** Вытаскивает последний JSON из data:-строк SSE-ответа. */
function parseSseData(text: string): unknown {
  const lines = text.split("\n").filter((l) => l.startsWith("data:"));
  for (let i = lines.length - 1; i >= 0; i--) {
    const raw = lines[i].slice(5).trim();
    if (!raw || raw === "[DONE]") continue;
    try {
      return JSON.parse(raw);
    } catch {
      continue;
    }
  }
  throw new Error("нет data: в SSE-ответе");
}

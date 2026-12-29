import { Pressable, Text, View, TextInput, ScrollView } from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import type { McpHealthItem } from "../shared/rpc";
import { FIXED_TOKENS, GROUPS, PROVIDER_ID, TOOLS } from "../shared/catalog";
import { diagRpc, mcpHealthRpc, statsRpc } from "../shared/rpc";
import { switchboardSettings } from "../shared/settings";
import { Toggle } from "./toggle";
import { useSwitchPointerFallback } from "./web";

export type SwitchboardStats = { active: number; total: number; mcpOn: number; mcpTotal: number; after: number };

export type SwitchboardPopoverProps = {
  theme: PluginTheme;
  layout: { compact: boolean };
  onStats?: (s: SwitchboardStats) => void;
  /** Включает raw-DOM фолбэк прессов (для DOM-портала на экране новой сессии). */
  fallback?: boolean;
};

export function SwitchboardPopover(props: SwitchboardPopoverProps) {
  const { theme, layout, fallback } = props;
  const paseo = usePaseo();
  const settings = useSettings(switchboardSettings);
  const mcpHealth = useRpc(mcpHealthRpc);
  const getStats = useRpc(statsRpc);
  const report = useRpc(diagRpc);
  /** Fire-and-forget диагностика в daemon.log — не должна влиять на UI. */
  const diag = useCallback(
    (event: string, detail?: string) => {
      void report({ event, detail }).catch(() => {});
    },
    [report],
  );
  const [healthItems, setHealthItems] = useState<McpHealthItem[]>([]);
  const [probing, setProbing] = useState(false);
  const refreshHealth = useCallback(async () => {
    setProbing(true);
    try {
      const res = await mcpHealth({});
      setHealthItems(res.items);
    } catch {
      // показываем прошлый результат
    } finally {
      setProbing(false);
    }
  }, [mcpHealth]);

  const [tab, setTab] = useState<"tools" | "mcp">("tools");
  useEffect(() => {
    if (tab === "mcp") void refreshHealth();
  }, [tab, refreshHealth]);
  const [groups, setGroups] = useState<Record<string, boolean>>({});
  const [disabled, setDisabled] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState(false);

  // Свежий стейт для raw-DOM фолбэка: слушатель вешается один раз на монтирование
  // панели, а маршрутизация должна видеть актуальные группы/списки.
  const stateRef = useRef({ groups, disabled, settings, patchGroups, toggleTool, toggleServer });
  stateRef.current = { groups, disabled, settings, patchGroups, toggleTool, toggleServer };
  // Дедуп прессов: RN-web и raw-фолбэк могут сработать на один клик — обрабатываем первый.
  const lastPressAt = useRef(new Map<string, number>());
  const shouldHandle = useCallback((testId: string): boolean => {
    const now = Date.now();
    const last = lastPressAt.current.get(testId) ?? 0;
    lastPressAt.current.set(testId, now);
    return now - last >= 350;
  }, []);
  const handleRawPress = useCallback(
    (testId: string) => {
      if (!shouldHandle(testId)) return;
      diag("raw-fallback", testId);
      const s = stateRef.current;
      if (testId.startsWith("sw-group-")) {
        const id = testId.slice("sw-group-".length);
        void s.patchGroups({ ...s.groups, [id]: !(s.groups[id] ?? true) }, id);
      } else if (testId.startsWith("sw-tool-")) {
        void s.toggleTool(testId.slice("sw-tool-".length));
      } else if (testId.startsWith("sw-server-")) {
        void s.toggleServer(testId.slice("sw-server-".length));
      } else if (testId.startsWith("sw-tab-")) {
        setTab(testId.slice("sw-tab-".length) as "tools" | "mcp");
      }
    },
    [diag, shouldHandle],
  );
  useSwitchPointerFallback(fallback === true, "sw-panel-root", handleRawPress);

  // Первичная загрузка конфига демона: группы + per-tool политика провайдера.
  useEffect(() => {
    void (async () => {
      try {
        const s = await getStats({});
        setGroups(s.groups);
        setDisabled(s.disabled);
        diag("stats-ok", `groups=${JSON.stringify(s.groups)}`);
      } catch (e) {
        const g: Record<string, boolean> = {};
        for (const grp of GROUPS) g[grp.id] = true;
        setGroups(g);
        diag("stats-fail", String(e));
      } finally {
        setLoaded(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const servers = settings.status === "ready" ? settings.values.servers : [];
  const healthById = new Map(healthItems.map((i) => [i.id, i]));

  const activeTools = TOOLS.filter((t) => (groups[t.g] ?? true) && !disabled.includes(t.name)).length;
  const mcpOn = servers.filter((s) => s.enabled).length;
  const after =
    FIXED_TOKENS +
    GROUPS.filter((g) => groups[g.id] ?? true).reduce((s, g) => s + g.tok, 0) -
    TOOLS.filter((t) => (groups[t.g] ?? true) && disabled.includes(t.name)).reduce((s, t) => s + t.tok, 0);

  // ВАЖНО: update({label}) при открытом поповере закрывает его поверхность (контракт
  // хоста) и может зациклить рендер. Поэтому статы уходят в чип ТОЛЬКО в момент
  // закрытия поповера (unmount), а не на каждый рендер.
  const statsRef = useRef<SwitchboardStats>({
    active: activeTools,
    total: TOOLS.length,
    mcpOn,
    mcpTotal: servers.length,
    after,
  });
  const onStatsRef = useRef(props.onStats);
  onStatsRef.current = props.onStats;
  statsRef.current = { active: activeTools, total: TOOLS.length, mcpOn, mcpTotal: servers.length, after };
  useEffect(() => {
    return () => onStatsRef.current?.(statsRef.current);
  }, []);

  // Оптимистичный апдейт без глобального лока: зависший/упавший RPC (рестарт
  // plugin-процесса и т.п.) не имеет права «замораживать» тоглы через disabled.
  // НО: и отката при ошибке тоже нет — мгновенный реверс выглядит для
  // пользователя как мёртвый тогл. Ошибка уходит в diag (daemon.log), состояние
  // синхронизируется при следующем открытии поповера.
  async function patchGroups(next: Record<string, boolean>, id: string) {
    setGroups(next);
    try {
      const full: Record<string, boolean> = {};
      for (const g of GROUPS) full[g.id] = next[g.id] ?? true;
      const res = await (paseo as any).config?.patch?.({ tools: { groups: full } });
      // Авторитетное состояние из ответа демона — лечит любой дрейф/отказ.
      const got = res?.config?.tools?.groups;
      if (got && typeof got === "object") setGroups({ ...next, ...got });
      diag("patch-groups-ok", `${id} → ${JSON.stringify(next)}`);
    } catch (e) {
      diag("patch-groups-fail", `${id}: ${String(e)}`);
    }
  }

  async function toggleTool(name: string) {
    const next = disabled.includes(name) ? disabled.filter((n) => n !== name) : [...disabled, name];
    setDisabled(next);
    try {
      const res = await (paseo as any).config?.patch?.({
        providers: { [PROVIDER_ID]: { paseoTools: { enabled: true, disabledTools: next } } },
      });
      const got = res?.config?.providers?.[PROVIDER_ID]?.paseoTools?.disabledTools;
      if (Array.isArray(got)) setDisabled(got);
      diag("patch-tool-ok", name);
    } catch (e) {
      diag("patch-tool-fail", `${name}: ${String(e)}`);
    }
  }

  async function toggleServer(id: string) {
    diag("press-server", `${id} (settings=${settings.status})`);
    if (settings.status !== "ready") return;
    const next = settings.values.servers.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    try {
      await settings.save({ ...settings.values, servers: next }, settings.revision);
      diag("patch-server-ok", id);
    } catch (e) {
      diag("patch-server-fail", `${id}: ${String(e)}`);
    }
    void refreshHealth();
  }

  const fg = theme.colors.foreground;
  const muted = theme.colors.foregroundMuted ?? "#9a9a9a";
  const line = "rgba(255,255,255,0.09)";
  const pad = layout.compact ? 10 : 14;

  const filtered = TOOLS.filter(
    (t) =>
      !query ||
      t.name.toLowerCase().includes(query.toLowerCase()) ||
      t.ds.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <View testID="sw-panel-root" style={{ width: 372, maxHeight: 432 }}>
      {/* вкладки: Инструменты / MCP */}
      <View style={{ flexDirection: "row", gap: 6, padding: pad, paddingBottom: 6 }}>
        {(
          [
            ["tools", "Инструменты"],
            ["mcp", "MCP"],
          ] as const
        ).map(([id, name]) => {
          const on = tab === id;
            return (
              <Pressable
                key={id}
                testID={`sw-tab-${id}`}
                onPress={() => {
                  if (!shouldHandle(`sw-tab-${id}`)) return;
                  diag("press-tab", id);
                  setTab(id);
                }}
                style={{
                flex: 1,
                alignItems: "center",
                paddingVertical: 7,
                borderRadius: 9,
                backgroundColor: on ? theme.colors.surface2 ?? "#242424" : "transparent",
                borderWidth: 1,
                borderColor: on ? "rgba(255,255,255,0.14)" : "transparent",
              }}
            >
              <Text style={{ color: on ? fg : muted, fontSize: 12.5, fontWeight: "600" }}>{name}</Text>
            </Pressable>
            );
          })}
      </View>

      {tab === "tools" ? (
        <View style={{ paddingHorizontal: pad, paddingBottom: pad }}>
          <Text style={{ color: muted, fontSize: 11, marginBottom: 4 }}>
            Промпт нового агента: ≈{after.toLocaleString("ru-RU")} tok
          </Text>
          {GROUPS.map((g) => {
            const on = groups[g.id] ?? true;
            return (
              <View key={g.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}>
                <Text style={{ color: fg, fontSize: 13, flex: 1 }} numberOfLines={1}>
                  {g.name} <Text style={{ color: muted, fontSize: 11 }}>{TOOLS.filter((t) => t.g === g.id).length}</Text>
                </Text>
                <Text style={{ color: "#7ee2a8", fontSize: 11, marginRight: 10 }}>
                  −{g.tok.toLocaleString("ru-RU")}
                </Text>
                <Toggle
                  on={loaded && on}
                  disabled={!loaded}
                  testID={loaded ? `sw-group-${g.id}` : undefined}
                  onChange={(v) => {
                    if (!shouldHandle(`sw-group-${g.id}`)) return;
                    diag("press-group", `${g.id} → ${v} (loaded=${loaded})`);
                    void patchGroups({ ...groups, [g.id]: v }, g.id);
                  }}
                />
              </View>
            );
          })}

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Поиск инструмента…"
            placeholderTextColor={muted}
            style={{
              marginTop: 8,
              borderWidth: 1,
              borderColor: line,
              borderRadius: 9,
              color: fg,
              fontSize: 12.5,
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          />
          {/* скроллбар появляется автоматически, когда список длинный */}
          <ScrollView style={{ marginTop: 4, maxHeight: 196 }} nestedScrollEnabled>
            {filtered.map((t) => {
              const gOn = groups[t.g] ?? true;
              const on = gOn && !disabled.includes(t.name);
              return (
                <View
                  key={t.name}
                  style={{ flexDirection: "row", alignItems: "center", paddingVertical: 5, gap: 8, opacity: on ? 1 : 0.45 }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: fg, fontSize: 12, fontFamily: "monospace" }} numberOfLines={1}>
                      {t.name}
                    </Text>
                    <Text style={{ color: muted, fontSize: 10.5 }} numberOfLines={1}>
                      {t.ds}
                    </Text>
                  </View>
                  <Text style={{ color: muted, fontSize: 10.5 }}>{t.tok} tok</Text>
                  <Toggle
                    on={on}
                    disabled={!gOn}
                    size="sm"
                    testID={gOn ? `sw-tool-${t.name}` : undefined}
                    onChange={() => {
                      if (!shouldHandle(`sw-tool-${t.name}`)) return;
                      diag("press-tool", `${t.name} (gOn=${gOn})`);
                      void toggleTool(t.name);
                    }}
                  />
                </View>
              );
            })}
            {filtered.length === 0 && <Text style={{ color: muted, fontSize: 12, padding: 8 }}>Ничего не найдено</Text>}
          </ScrollView>
          <Text style={{ color: muted, fontSize: 10.5, marginTop: 6 }}>
            🔒 read/bash/edit/write/question — ядро pi · per-tool → {PROVIDER_ID}.paseoTools.disabledTools · открытые агенты — после reopen
          </Text>
        </View>
      ) : (
        <View style={{ paddingHorizontal: pad, paddingBottom: pad }}>
          <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled>
            {servers.length === 0 && (
              <Text style={{ color: muted, fontSize: 12, paddingVertical: 10 }}>
                Серверов нет. Добавьте их в Settings → Plugins → Switchboard.
              </Text>
            )}
            {servers.map((s) => {
              const h = healthById.get(s.id);
              const color = !s.enabled
                ? muted
                : h?.status === "ok"
                  ? "#3fb950"
                  : h?.status === "unreachable"
                    ? "#f85149"
                    : muted;
              const toolsTxt = s.enabled ? (h?.tools != null ? `${h.tools} tools` : h?.status === "ok" ? "✓" : "—") : "off";
              return (
                <View
                  key={s.id}
                  style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7, gap: 8, opacity: s.enabled ? 1 : 0.5 }}
                >
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: fg, fontSize: 13 }}>{s.name}</Text>
                    <Text style={{ color: muted, fontSize: 10.5 }} numberOfLines={1}>
                      {s.spec.type === "stdio" ? `${s.spec.command} ${s.spec.args.join(" ")}`.trim() : s.spec.url}
                    </Text>
                  </View>
                  <Text style={{ color: muted, fontSize: 10.5 }}>{toolsTxt}</Text>
                  <Toggle
                    on={s.enabled}
                    disabled={settings.status !== "ready"}
                    testID={settings.status === "ready" ? `sw-server-${s.id}` : undefined}
                    onChange={() => {
                      if (!shouldHandle(`sw-server-${s.id}`)) return;
                      void toggleServer(s.id);
                    }}
                  />
                </View>
              );
            })}
          </ScrollView>
          <Pressable
            onPress={() => void refreshHealth()}
            style={{
              marginTop: 8,
              alignSelf: "flex-start",
              borderWidth: 1,
              borderColor: line,
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text style={{ color: muted, fontSize: 11.5 }}>{probing ? "Проверка…" : "↻ Проверить health"}</Text>
          </Pressable>
          <Text style={{ color: muted, fontSize: 10.5, marginTop: 6 }}>
            Инъекция: agent.open.before → mcpServers · переоткрытие — перед следующим промптом · в env только $&#123;VAR&#125;
          </Text>
        </View>
      )}
    </View>
  );
}

import { Pressable, Text, TextInput, View } from "react-native";
import { useState } from "react";
import { useSettings } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";
import { switchboardSettings } from "../shared/settings";
import { Toggle } from "./toggle";

const inputStyle = {
  flex: 1,
  marginLeft: 10,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.09)",
  borderRadius: 9,
  color: "#ececec",
  fontSize: 12.5,
  paddingHorizontal: 10,
  paddingVertical: 6,
  backgroundColor: "rgba(255,255,255,0.03)",
} as const;

/** Settings → Plugins → Switchboard: управление декларациями MCP-серверов. */
export function McpServersSettings() {
  const settings = useSettings(switchboardSettings);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"stdio" | "http">("stdio");
  const [target, setTarget] = useState("");
  const [args, setArgs] = useState("");
  const [error, setError] = useState<string | null>(null);

  const values = settings.status === "ready" ? settings.values : { servers: [], appendUsageHint: true };

  async function persist(servers: typeof values.servers) {
    if (settings.status !== "ready") return;
    const ok = await settings.save({ ...settings.values, servers }, settings.revision);
    setError(ok ? null : "Не удалось сохранить (конфликт ревизий?) — попробуйте ещё раз");
  }

  function addServer() {
    const clean = name.trim();
    const t = target.trim();
    if (!clean || !t) {
      setError("Нужны имя и команда/URL");
      return;
    }
    if (values.servers.some((s) => s.name === clean)) {
      setError("Сервер с таким именем уже есть");
      return;
    }
    const id = `${clean}-${Date.now().toString(36)}`;
    const server =
      kind === "stdio"
        ? {
            id,
            name: clean,
            enabled: true,
            spec: {
              type: "stdio" as const,
              command: t.split(/\s+/)[0],
              args: [...t.split(/\s+/).slice(1), ...args.split(/\s+/).filter(Boolean)],
              env: [],
            },
          }
        : { id, name: clean, enabled: true, spec: { type: "http" as const, url: t } };
    void persist([...values.servers, server]);
    setName("");
    setTarget("");
    setArgs("");
  }

  return (
    <View>
      <SettingsSection title="MCP-серверы" info="Декларации инжектируются в агентов через agent.open.before">
        <SettingsCard>
          {values.servers.length === 0 && <SettingsRow label="Серверов нет" hint="Добавьте первый ниже" />}
          {values.servers.map((s) => (
            <SettingsRow
              key={s.id}
              label={s.name}
              hint={
                s.spec.type === "stdio"
                  ? `stdio · ${s.spec.command} ${s.spec.args.join(" ")}`.trim()
                  : `${s.spec.type} · ${s.spec.url}`
              }
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Удалить ${s.name}`}
                  onPress={() => void persist(values.servers.filter((x) => x.id !== s.id))}
                  style={{ paddingHorizontal: 8, paddingVertical: 4 }}
                >
                  <Text style={{ color: "#f85149", fontSize: 12 }}>Удалить</Text>
                </Pressable>
                <Toggle
                  on={s.enabled}
                  onChange={(v) =>
                    void persist(values.servers.map((x) => (x.id === s.id ? { ...x, enabled: v } : x)))
                  }
                />
              </View>
            </SettingsRow>
          ))}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Добавить сервер">
        <SettingsCard>
          <SettingsRow label="Имя">
            <TextInput style={inputStyle} value={name} onChangeText={setName} placeholder="github" placeholderTextColor="#7d7d7d" />
          </SettingsRow>
          <SettingsRow label="Тип" hint="stdio — локальная команда, http — URL MCP">
            <View style={{ flexDirection: "row", gap: 6, marginLeft: 10 }}>
              {(["stdio", "http"] as const).map((k) => (
                <Pressable
                  key={k}
                  onPress={() => setKind(k)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: kind === k ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.08)",
                    backgroundColor: kind === k ? "#242424" : "transparent",
                  }}
                >
                  <Text style={{ fontSize: 12, color: kind === k ? "#ececec" : "#9a9a9a" }}>{k}</Text>
                </Pressable>
              ))}
            </View>
          </SettingsRow>
          <SettingsRow
            label={kind === "stdio" ? "Команда" : "URL"}
            hint={kind === "stdio" ? "например: npx -y @modelcontextprotocol/server-fs ~/projects" : "например: https://host/mcp"}
          >
            <TextInput
              style={inputStyle}
              value={target}
              onChangeText={setTarget}
              placeholder={kind === "stdio" ? "команда + аргументы" : "https://…"}
              placeholderTextColor="#7d7d7d"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </SettingsRow>
          {kind === "stdio" && (
            <SettingsRow label="Доп. аргументы" hint="через пробел, опционально">
              <TextInput
                style={inputStyle}
                value={args}
                onChangeText={setArgs}
                placeholder="--root ~/projects"
                placeholderTextColor="#7d7d7d"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </SettingsRow>
          )}
          <SettingsRow label="Добавить" error={error ?? undefined}>
            <Pressable
              accessibilityRole="button"
              onPress={addServer}
              style={{ backgroundColor: "#1e9e55", borderRadius: 9, paddingHorizontal: 14, paddingVertical: 7, marginLeft: 10 }}
            >
              <Text style={{ color: "#fff", fontSize: 12.5, fontWeight: "600" }}>+ Добавить</Text>
            </Pressable>
          </SettingsRow>
          <SettingsRow
            label="Секреты"
            hint="В команде/URL/env — только ${VAR}-ссылки: значения резолвятся из окружения демона (~/.secrets.env). В settings-JSON секреты не пишутся."
          >
            <View />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Системный хинт">
        <SettingsCard>
          <SettingsRow label="Подсказывать агенту про MCP" hint="appendSystemPrompt со списком включённых серверов">
            <Toggle
              on={values.appendUsageHint}
              onChange={(v) => {
                if (settings.status === "ready") void settings.save({ ...settings.values, appendUsageHint: v }, settings.revision);
              }}
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
      {settings.status === "invalid" && (
        <Text style={{ color: "#f85149", fontSize: 12, padding: 12 }}>
          Документ настроек повреждён: {String(settings.error)}
        </Text>
      )}
    </View>
  );
}

import { Pressable, Text, View } from "react-native";
import { useEffect, useState } from "react";
import { useRpc, type PluginNewWorkspaceItemProps } from "@getpaseo/plugin/client";
import { SwitchboardPopover } from "./popover";
import { statsRpc } from "../shared/rpc";
import { renderDomPortal } from "./web";

/** Жёлтый warn-акцент: выделяется на зелёном терминальном фоне Cogmind. */
const YELLOW = "#d4d43a";

/**
 * Экран «Новое рабочее пространство»: warn-кнопка «настроить инструменты ДО старта».
 * Клик открывает тот же свитчборд-поповер. Панель рендерится порталом в body —
 * иначе stacking-контексты формы перекрывают fixed-панель.
 */
export function NewSessionSwitchboardItem(props: PluginNewWorkspaceItemProps) {
  const { theme, layout } = props;
  const fetchStats = useRpc(statsRpc);
  const [counts, setCounts] = useState<{ active: number; mcpOn: number } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const s = await fetchStats({});
        setCounts({ active: s.active, mcpOn: s.mcpOn });
      } catch {
        // кнопка работает и без цифр
      }
    })();
  }, [fetchStats]);

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Настроить инструменты до старта сессии"
        onPress={() => setOpen((v) => !v)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderWidth: 1,
          borderColor: YELLOW,
          backgroundColor: "rgba(212, 212, 58, 0.07)",
          borderRadius: 4,
          paddingVertical: 10,
          paddingHorizontal: 14,
          alignSelf: "flex-start",
        }}
      >
        <Text style={{ color: YELLOW, fontSize: 15 }}>⚠️</Text>
        <Text style={{ color: YELLOW, fontSize: 13, fontWeight: "700", letterSpacing: 0.3 }}>
          Настроить инструменты ДО старта
        </Text>
        {counts && (
          <Text style={{ color: "rgba(212, 212, 58, 0.55)", fontSize: 12 }}>
            {counts.active} инстр · {counts.mcpOn} MCP
          </Text>
        )}
      </Pressable>

      {open &&
        renderDomPortal(
          <View
            style={
              {
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 9998,
              } as any
            }
          >
            {/* подложка: клик мимо панели закрывает */}
            <Pressable
              onPress={() => setOpen(false)}
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            />
            <View
              style={
                {
                  position: "absolute",
                  top: 130,
                  right: 60,
                  zIndex: 9999,
                  backgroundColor: theme.colors.surface0 ?? "#141414",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.1)",
                  borderRadius: 16,
                  overflow: "hidden",
                  boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
                } as any
              }
            >
              <SwitchboardPopover
                theme={theme}
                layout={layout}
                onStats={(s) => setCounts({ active: s.active, mcpOn: s.mcpOn })}
              />
            </View>
          </View>,
        )}
    </View>
  );
}
